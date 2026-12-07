import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import {
  generateCodeMentorHint,
  generateDoubtAssist,
  generateStudyRecommendations,
  isGeminiConfigured,
  runSmartCampusSearch,
} from './server/ai.ts';
import {
  type AuthenticatedRequest,
  createRateLimiter,
  createSessionToken,
  logAudit,
  requireAuth,
  requireRole,
  revokeAllOtherUserSessions,
  revokeSessionToken,
  type UserRole,
} from './server/auth.ts';
import {
  db,
  hashPassword,
  runMigrations,
  seedAdminContactThreads,
  seedClassAttendance,
  seedDemoDatabase,
  seedEdTechExtensions,
  seedLeaveApplications,
  UPLOADS_DIR,
  verifyPassword,
} from './server/db.ts';
import {
  syncAssignmentSubmissionToPg,
  syncAssignmentToPg,
  syncAttendanceRecordToPg,
  syncNoticeToPg,
  upsertPgUser,
} from './server/cloudSync.ts';
import {
  blockIpAddress,
  buildOtpAuthUri,
  buildSanitizedDatabaseSnapshot,
  cloudflareAndFirewallMiddleware,
  consumeRecoveryCode,
  create2faChallengeToken,
  createServerBackupSnapshot,
  generateBase32Secret,
  generateRecoveryCodes,
  getClientSecurityContext,
  getSecuritySetting,
  httpsAndHeadersMiddleware,
  listServerBackups,
  resolveSafeBackupPath,
  unblockIpAddress,
  validateStrongPassword,
  verify2faChallengeToken,
  verifyServerBackup,
  verifyTotpCode,
} from './server/security.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';

dotenv.config();

runMigrations();
seedDemoDatabase();
seedEdTechExtensions();
seedClassAttendance();
seedLeaveApplications();
seedAdminContactThreads();

const app = express();
const PORT = 3000;

app.set('trust proxy', true);
app.use(httpsAndHeadersMiddleware);
app.use(express.json({ limit: '10mb' }));
app.use(cloudflareAndFirewallMiddleware);

const authLimiter = createRateLimiter('auth', 25, 60 * 1000);
const aiLimiter = createRateLimiter('ai', 20, 60 * 1000);
const mutationLimiter = createRateLimiter('mutation', 60, 60 * 1000);

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MO';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getProfileForUser(userId: number, role: UserRole) {
  if (role === 'student') {
    return db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(userId) || null;
  }
  if (role === 'teacher') {
    const row = db.prepare('SELECT * FROM teacher_profiles WHERE user_id = ?').get(userId) as
      | (Record<string, unknown> & { subjects_json?: string })
      | undefined;
    if (!row) return null;
    return {
      ...row,
      subjects: JSON.parse(row.subjects_json || '[]'),
    };
  }
  if (role === 'staff') {
    return db.prepare('SELECT * FROM staff_profiles WHERE user_id = ?').get(userId) || null;
  }
  return { department: 'Central Network Administration', clearance: 'Full Campus Governance' };
}

function createNotification(userId: number, title: string, message: string, linkTab = '') {
  db.prepare('INSERT INTO notifications (user_id, title, message, link_tab) VALUES (?, ?, ?, ?)').run(
    userId,
    title,
    message,
    linkTab
  );
}

function normalizeInstitutionalCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

function isValidInstitutionalCode(code: string): boolean {
  return /^[A-Z0-9_-]{3,32}$/.test(code);
}

function isInstitutionalCodeTaken(code: string, excludeUserId?: number): boolean {
  const upper = code.trim().toUpperCase();
  const s = excludeUserId
    ? db.prepare('SELECT 1 FROM student_profiles WHERE UPPER(student_code) = ? AND user_id != ?').get(upper, excludeUserId)
    : db.prepare('SELECT 1 FROM student_profiles WHERE UPPER(student_code) = ?').get(upper);
  if (s) return true;
  const t = excludeUserId
    ? db.prepare('SELECT 1 FROM teacher_profiles WHERE UPPER(employee_code) = ? AND user_id != ?').get(upper, excludeUserId)
    : db.prepare('SELECT 1 FROM teacher_profiles WHERE UPPER(employee_code) = ?').get(upper);
  if (t) return true;
  const st = excludeUserId
    ? db.prepare('SELECT 1 FROM staff_profiles WHERE UPPER(staff_code) = ? AND user_id != ?').get(upper, excludeUserId)
    : db.prepare('SELECT 1 FROM staff_profiles WHERE UPPER(staff_code) = ?').get(upper);
  return Boolean(st);
}

function findUserByIdentifier(rawIdentifier: string) {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return undefined;

  if (trimmed.includes('@')) {
    return db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(trimmed.toLowerCase()) as any;
  }

  const byUsername = db
    .prepare("SELECT * FROM users WHERE LOWER(username) = ? AND username IS NOT NULL AND username != ''")
    .get(trimmed.toLowerCase()) as any;
  if (byUsername) return byUsername;

  const upperCode = trimmed.toUpperCase();
  const fromStudent = db
    .prepare(
      `SELECT u.* FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE UPPER(sp.student_code) = ? AND u.role = 'student'`
    )
    .get(upperCode) as any;
  if (fromStudent) return fromStudent;

  const fromTeacher = db
    .prepare(
      `SELECT u.* FROM users u
       JOIN teacher_profiles tp ON tp.user_id = u.id
       WHERE UPPER(tp.employee_code) = ? AND u.role = 'teacher'`
    )
    .get(upperCode) as any;
  if (fromTeacher) return fromTeacher;

  const fromStaff = db
    .prepare(
      `SELECT u.* FROM users u
       JOIN staff_profiles st ON st.user_id = u.id
       WHERE UPPER(st.staff_code) = ? AND u.role = 'staff'`
    )
    .get(upperCode) as any;
  if (fromStaff) return fromStaff;

  return undefined;
}

// ---------------- PUBLIC & HEALTH ----------------

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'MEGA ONE Smart Campus API', aiConfigured: isGeminiConfigured() });
});

app.get('/api/public/overview', (_req, res) => {
  const counts = {
    students: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get() as { c: number }).c,
    teachers: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'teacher'").get() as { c: number }).c,
    staff: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'staff'").get() as { c: number }).c,
    notices: (db.prepare('SELECT COUNT(*) as c FROM notices').get() as { c: number }).c,
    resources: (db.prepare('SELECT COUNT(*) as c FROM learning_resources').get() as { c: number }).c,
    answeredQuestions: (db.prepare("SELECT COUNT(*) as c FROM questions WHERE status = 'answered'").get() as { c: number }).c,
  };

  const recentNotices = db
    .prepare(
      `SELECT id, title, category, priority, event_date, is_pinned, is_demo, created_at
       FROM notices WHERE target_role IN ('all', 'student')
       ORDER BY is_pinned DESC, created_at DESC LIMIT 4`
    )
    .all();

  res.json({
    institution: 'Mega College, Nepal',
    platform: 'MEGA ONE — The Living Intelligence Network',
    aiConfigured: isGeminiConfigured(),
    counts,
    recentNotices,
    adminContact: {
      email: getSecuritySetting('admin_contact_email', 'administration@megacollege.edu.np'),
      phone: getSecuritySetting('admin_contact_phone', '+977-01-4490123'),
      emergencyPhone: getSecuritySetting('admin_emergency_phone', '+977-9801002026'),
      officeHours: getSecuritySetting('admin_office_hours', 'Sun - Fri, 06:30 AM - 04:00 PM'),
      location: getSecuritySetting('admin_office_location', 'Block A, Ground Floor — Central Administration Office, Mega College, Nepal'),
    },
  });
});

// ---------------- AUTHENTICATION ----------------

app.post('/api/auth/register', authLimiter, (req, res) => {
  const { fullName, username, email, password, role, faculty, semester, studentCode, teacherCode, employeeCode, staffCode, department } =
    req.body || {};

  if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 80) {
    res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    return;
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const pwCheck = validateStrongPassword(password);
  if (!pwCheck.ok) {
    res.status(400).json({ error: pwCheck.error || 'Password does not meet security policy requirements.' });
    return;
  }

  // Self-registration is restricted to non-admin roles
  const allowedSelfRoles: UserRole[] = ['student', 'teacher', 'staff'];
  const requestedRole: UserRole = allowedSelfRoles.includes(role) ? role : 'student';

  const settingRow = db.prepare("SELECT value FROM system_settings WHERE key = 'allow_student_registration'").get() as
    | { value: string }
    | undefined;
  if (settingRow && settingRow.value === 'false') {
    res.status(403).json({ error: 'Self-registration is currently disabled by an administrator.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  let cleanUsername = '';
  if (typeof username === 'string' && username.trim()) {
    cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      res.status(400).json({
        error: 'Username must be 3 to 32 characters using letters, numbers, dots, underscores, or hyphens.',
      });
      return;
    }
    const existingUsername = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(cleanUsername);
    if (existingUsername) {
      res.status(409).json({ error: 'This username is already taken. Please choose another.' });
      return;
    }
  } else {
    const base = normalizedEmail.split('@')[0].replace(/[^a-z0-9._-]/g, '_').slice(0, 24) || 'user';
    cleanUsername = base.length >= 3 ? base : `user_${Date.now().toString().slice(-4)}`;
    if (db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(cleanUsername)) {
      cleanUsername = `${cleanUsername.slice(0, 24)}_${Date.now().toString().slice(-4)}`;
    }
  }

  const customCode =
    requestedRole === 'student'
      ? normalizeInstitutionalCode(studentCode)
      : requestedRole === 'teacher'
        ? normalizeInstitutionalCode(teacherCode || employeeCode)
        : normalizeInstitutionalCode(staffCode);

  if (customCode) {
    if (!isValidInstitutionalCode(customCode)) {
      res.status(400).json({
        error: 'Institutional ID must be 3 to 32 characters using letters, numbers, hyphens, or underscores.',
      });
      return;
    }
    if (isInstitutionalCodeTaken(customCode)) {
      res.status(409).json({ error: 'This Student, Teacher, or Staff ID is already assigned to another account.' });
      return;
    }
  }

  const initials = getInitials(fullName);
  const hash = hashPassword(password);

  try {
    let assignedCode = customCode;
    const createdUserId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO users (full_name, username, email, password_hash, role, is_active, is_demo, avatar_initials)
           VALUES (?, ?, ?, ?, ?, 1, 0, ?)`
        )
        .run(fullName.trim(), cleanUsername, normalizedEmail, hash, requestedRole, initials);
      const uid = Number(info.lastInsertRowid);

      if (requestedRole === 'student') {
        assignedCode = customCode || `MC-2026-${String(uid).padStart(4, '0')}`;
        db.prepare(
          `INSERT INTO student_profiles (user_id, student_code, faculty, semester, batch_year)
           VALUES (?, ?, ?, ?, '2083 BS')`
        ).run(
          uid,
          assignedCode,
          typeof faculty === 'string' && faculty.trim() ? faculty.trim() : 'BSc.CSIT',
          typeof semester === 'string' && semester.trim() ? semester.trim() : '1st Semester'
        );
      } else if (requestedRole === 'teacher') {
        assignedCode = customCode || `MC-FAC-${String(uid).padStart(4, '0')}`;
        db.prepare(
          `INSERT INTO teacher_profiles (user_id, employee_code, department, subjects_json)
           VALUES (?, ?, ?, '[]')`
        ).run(uid, assignedCode, typeof department === 'string' && department.trim() ? department.trim() : 'Computer Science');
      } else if (requestedRole === 'staff') {
        assignedCode = customCode || `MC-STF-${String(uid).padStart(4, '0')}`;
        db.prepare(
          `INSERT INTO staff_profiles (user_id, staff_code, department)
           VALUES (?, ?, ?)`
        ).run(uid, assignedCode, typeof department === 'string' && department.trim() ? department.trim() : 'Campus Operations');
      }
      return uid;
    })();

    const user = db
      .prepare('SELECT id, full_name, username, email, role, is_active, is_demo, avatar_initials FROM users WHERE id = ?')
      .get(createdUserId) as any;

    const idLabel =
      user.role === 'student' ? 'Student ID' : user.role === 'teacher' ? 'Teacher ID' : 'Staff ID';
    const token = createSessionToken(user);
    createNotification(
      user.id,
      'Welcome to MEGA ONE',
      `Your Mega College account is active. Your ${idLabel} is ${assignedCode}.`,
      'overview'
    );
    logAudit({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'USER_REGISTER',
      targetType: 'user',
      targetId: user.id,
      details: `Registered new ${user.role} account (${assignedCode}).`,
      ipAddress: req.ip,
    });

    res.status(201).json({ token, user, profile: getProfileForUser(user.id, user.role) });
  } catch (err: any) {
    if (String(err?.message).includes('UNIQUE')) {
      res.status(409).json({ error: 'Student/Teacher/Staff ID or email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create account.' });
  }
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const { identifier, username, email, password, role } = req.body || {};
  const rawIdentifier =
    typeof identifier === 'string' && identifier.trim()
      ? identifier
      : typeof username === 'string' && username.trim()
        ? username
        : email;

  if (typeof rawIdentifier !== 'string' || !rawIdentifier.trim() || typeof password !== 'string') {
    res.status(400).json({ error: 'Username (or ID/email) and password are required.' });
    return;
  }

  const trimmedIdentifier = rawIdentifier.trim();
  const row = findUserByIdentifier(trimmedIdentifier);
  const roleMatches = !role || !['student', 'teacher', 'staff', 'admin'].includes(role) || row?.role === role;

  if (!row || !roleMatches || !verifyPassword(password, row.password_hash)) {
    logAudit({
      actorEmail: trimmedIdentifier,
      actorRole: 'anonymous',
      action: 'LOGIN_FAILED',
      targetType: 'auth',
      details: 'Invalid username/ID/email or password attempt.',
      ipAddress: req.ip,
    });
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  if (!row.is_active) {
    res.status(403).json({ error: 'Account is deactivated. Contact campus administration.' });
    return;
  }

  const user = {
    id: row.id,
    full_name: row.full_name,
    username: row.username || undefined,
    email: row.email,
    role: row.role as UserRole,
    is_active: row.is_active,
    is_demo: row.is_demo,
    avatar_initials: row.avatar_initials,
  };

  const twoFaRow = db.prepare('SELECT enabled FROM user_2fa WHERE user_id = ?').get(user.id) as
    | { enabled: number }
    | undefined;
  if (twoFaRow?.enabled === 1) {
    const challengeToken = create2faChallengeToken(user.id);
    res.json({
      requires2fa: true,
      challengeToken,
      role: user.role,
    });
    return;
  }

  const token = createSessionToken(user);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'LOGIN_SUCCESS',
    targetType: 'auth',
    targetId: user.id,
    details: trimmedIdentifier.includes('@') ? 'Authenticated via email and password.' : `Authenticated via ${user.role} ID (${trimmedIdentifier.toUpperCase()}).`,
    ipAddress: req.ip,
  });

  res.json({ token, user, profile: getProfileForUser(user.id, user.role) });
});

app.post('/api/auth/verify-2fa', authLimiter, (req, res) => {
  const { challengeToken, code } = req.body || {};
  if (typeof challengeToken !== 'string' || typeof code !== 'string' || !code.trim()) {
    res.status(400).json({ error: 'Challenge token and 6-digit authenticator or recovery code are required.' });
    return;
  }

  const userId = verify2faChallengeToken(challengeToken);
  if (!userId) {
    res.status(401).json({ error: '2FA verification window expired. Please sign in again.' });
    return;
  }

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
  if (!row || !row.is_active) {
    res.status(403).json({ error: 'Account unavailable or deactivated.' });
    return;
  }

  const twoFa = db.prepare('SELECT secret_base32, enabled FROM user_2fa WHERE user_id = ?').get(userId) as
    | { secret_base32: string; enabled: number }
    | undefined;
  if (!twoFa || twoFa.enabled !== 1) {
    res.status(400).json({ error: 'Two-factor authentication is not enabled on this account.' });
    return;
  }

  const totpValid = verifyTotpCode(twoFa.secret_base32, code.trim());
  const recoveryValid = !totpValid && consumeRecoveryCode(userId, code.trim());

  if (!totpValid && !recoveryValid) {
    logAudit({
      actorId: row.id,
      actorEmail: row.email,
      actorRole: row.role,
      action: 'LOGIN_2FA_FAILED',
      targetType: 'auth',
      targetId: row.id,
      details: 'Invalid 2FA authenticator or recovery code.',
      ipAddress: req.ip,
    });
    res.status(401).json({ error: 'Invalid 2FA authenticator or recovery code.' });
    return;
  }

  const user = {
    id: row.id,
    full_name: row.full_name,
    username: row.username || undefined,
    email: row.email,
    role: row.role as UserRole,
    is_active: row.is_active,
    is_demo: row.is_demo,
    avatar_initials: row.avatar_initials,
  };
  const token = createSessionToken(user);

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'LOGIN_2FA_SUCCESS',
    targetType: 'auth',
    targetId: user.id,
    details: recoveryValid ? 'Signed in using a 2FA recovery code.' : 'Signed in with 2FA TOTP verification.',
    ipAddress: req.ip,
  });

  res.json({ token, user, profile: getProfileForUser(user.id, user.role) });
});

app.post('/api/auth/demo-login', authLimiter, (req, res) => {
  const { role } = req.body || {};
  if (!['student', 'teacher', 'staff', 'admin'].includes(role)) {
    res.status(400).json({ error: 'Valid demo role required (student, teacher, staff, admin).' });
    return;
  }

  const row = db
    .prepare('SELECT id, full_name, username, email, role, is_active, is_demo, avatar_initials FROM users WHERE role = ? AND is_demo = 1 LIMIT 1')
    .get(role) as any;

  if (!row) {
    res.status(404).json({ error: 'Demo account for this role was not found.' });
    return;
  }
  if (!row.is_active) {
    res.status(403).json({ error: 'Demo account is currently disabled by administrator.' });
    return;
  }

  const token = createSessionToken(row);
  logAudit({
    actorId: row.id,
    actorEmail: row.email,
    actorRole: row.role,
    action: 'DEMO_LOGIN',
    targetType: 'auth',
    targetId: row.id,
    details: `Entered Live Demonstration Mode as ${row.role}.`,
    ipAddress: req.ip,
  });

  res.json({ token, user: row, profile: getProfileForUser(row.id, row.role) });
});

app.post('/api/auth/firebase', authLimiter, async (req, res) => {
  const { idToken, requestedRole, enforcePortalRole } = req.body || {};
  if (typeof idToken !== 'string' || !idToken.trim()) {
    res.status(400).json({ error: 'Firebase ID token is required.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken.trim());
    const email = (decoded.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Google account did not provide a verified email address.' });
      return;
    }

    const displayName = (decoded.name || email.split('@')[0] || 'Mega Member').trim().slice(0, 80);
    let existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;

    if (existing && enforcePortalRole && requestedRole && ['student', 'teacher', 'staff', 'admin'].includes(requestedRole) && existing.role !== requestedRole) {
      res.status(403).json({
        error:
          requestedRole === 'teacher'
            ? 'Teacher portal access is restricted to Teacher accounts only.'
            : `This Google account is registered as ${existing.role}, not ${requestedRole}.`,
      });
      return;
    }

    if (!existing) {
      const safeRole: UserRole =
        email === 'sujanaachalsingh@gmail.com' && !(enforcePortalRole && requestedRole === 'teacher')
          ? 'admin'
          : ['student', 'teacher', 'staff'].includes(requestedRole)
            ? requestedRole
            : 'student';
      const randomPass = crypto.randomBytes(24).toString('hex');
      const createdId = db.transaction(() => {
        const info = db
          .prepare(
            `INSERT INTO users (full_name, email, password_hash, role, is_active, is_demo, avatar_initials)
             VALUES (?, ?, ?, ?, 1, 0, ?)`
          )
          .run(displayName, email, hashPassword(randomPass), safeRole, getInitials(displayName));
        const uid = Number(info.lastInsertRowid);

        if (safeRole === 'student') {
          db.prepare(
            `INSERT INTO student_profiles (user_id, student_code, faculty, semester, batch_year)
             VALUES (?, ?, 'BSc.CSIT', '5th Semester', '2083 BS')`
          ).run(uid, `MC-2026-${String(uid).padStart(4, '0')}`);
        } else if (safeRole === 'teacher') {
          db.prepare(
            `INSERT INTO teacher_profiles (user_id, employee_code, department, subjects_json)
             VALUES (?, ?, 'Computer Science', '[]')`
          ).run(uid, `MC-FAC-${String(uid).padStart(4, '0')}`);
        } else if (safeRole === 'staff') {
          db.prepare(
            `INSERT INTO staff_profiles (user_id, staff_code, department)
             VALUES (?, ?, 'Campus Operations')`
          ).run(uid, `MC-STF-${String(uid).padStart(4, '0')}`);
        }
        return uid;
      })();

      existing = db.prepare('SELECT * FROM users WHERE id = ?').get(createdId);
      createNotification(createdId, 'Welcome to MEGA ONE', 'Signed in via Google institutional verification.', 'overview');
    }

    if (!existing.is_active) {
      res.status(403).json({ error: 'Account is deactivated. Contact campus administration.' });
      return;
    }

    await upsertPgUser({
      uid: decoded.uid,
      email: existing.email,
      fullName: existing.full_name,
      role: existing.role,
    }).catch((err) => console.error('Cloud SQL user sync warning:', err));

    const user = {
      id: existing.id,
      full_name: existing.full_name,
      email: existing.email,
      role: existing.role as UserRole,
      is_active: existing.is_active,
      is_demo: existing.is_demo,
      avatar_initials: existing.avatar_initials,
    };

    const token = createSessionToken(user);
    logAudit({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'GOOGLE_LOGIN_SUCCESS',
      targetType: 'auth',
      targetId: user.id,
      details: 'Authenticated via Google Sign-In (Firebase Auth).',
      ipAddress: req.ip,
    });

    res.json({ token, user, profile: getProfileForUser(user.id, user.role) });
  } catch (err) {
    console.error('Firebase token verification error:', err);
    res.status(401).json({ error: 'Google sign-in verification failed. Please try again.' });
  }
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.tokenJti) revokeSessionToken(req.tokenJti);
  if (req.user) {
    logAudit({
      actorId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'LOGOUT',
      targetType: 'auth',
      targetId: req.user.id,
      ipAddress: req.ip,
    });
  }
  res.json({ ok: true });
});

app.post('/api/auth/request-reset', authLimiter, (req, res) => {
  const { identifier, email } = req.body || {};
  const rawIdentifier = typeof identifier === 'string' && identifier.trim() ? identifier : email;
  if (typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
    res.status(400).json({ error: 'Student/Teacher/Staff ID or email address is required.' });
    return;
  }
  const user = findUserByIdentifier(rawIdentifier);

  if (!user) {
    // Generic response to prevent account enumeration
    res.json({ ok: true, message: 'If an account matches that ID or email, a verification code has been issued.' });
    return;
  }

  const resetCode = String(crypto.randomInt(100000, 999999));
  db.prepare(
    `INSERT INTO password_reset_tokens (user_id, reset_code, expires_at, used)
     VALUES (?, ?, datetime('now', '+15 minutes'), 0)`
  ).run(user.id, resetCode);

  createNotification(
    user.id,
    'Password Reset Verification Code',
    `Your 6-digit password reset verification code is ${resetCode} (expires in 15 minutes).`,
    'profile'
  );

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'PASSWORD_RESET_REQUEST',
    targetType: 'user',
    targetId: user.id,
    details: 'Issued 15-minute password reset code.',
    ipAddress: req.ip,
  });

  // In Live Demo Mode (when no SMTP server is configured), surface previewCode only for demo accounts so evaluators can test end-to-end
  res.json({
    ok: true,
    message: 'Reset verification code issued (valid 15 minutes).',
    demoPreviewCode: user.is_demo ? resetCode : undefined,
  });
});

app.post('/api/auth/confirm-reset', authLimiter, (req, res) => {
  const { identifier, email, resetCode, newPassword } = req.body || {};
  const rawIdentifier = typeof identifier === 'string' && identifier.trim() ? identifier : email;
  if (typeof rawIdentifier !== 'string' || !rawIdentifier.trim() || typeof resetCode !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ error: 'ID or email, reset code, and new password are required.' });
    return;
  }
  const pwCheck = validateStrongPassword(newPassword);
  if (!pwCheck.ok) {
    res.status(400).json({ error: pwCheck.error || 'New password does not meet security policy requirements.' });
    return;
  }

  const user = findUserByIdentifier(rawIdentifier);
  if (!user) {
    res.status(400).json({ error: 'Invalid reset code or ID/email.' });
    return;
  }

  const tokenRow = db
    .prepare(
      `SELECT id FROM password_reset_tokens
       WHERE user_id = ? AND reset_code = ? AND used = 0 AND expires_at > datetime('now')
       ORDER BY id DESC LIMIT 1`
    )
    .get(user.id, resetCode.trim()) as { id: number } | undefined;

  if (!tokenRow) {
    res.status(400).json({ error: 'Invalid or expired reset verification code.' });
    return;
  }

  db.transaction(() => {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      hashPassword(newPassword),
      user.id
    );
    db.prepare('UPDATE password_reset_tokens SET used = 1 WHERE id = ?').run(tokenRow.id);
  })();

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'PASSWORD_RESET_COMPLETE',
    targetType: 'user',
    targetId: user.id,
    ipAddress: req.ip,
  });

  res.json({ ok: true, message: 'Password updated successfully. You may now sign in.' });
});

// ---------------- PROFILE & SESSION ----------------

app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const unreadNotifications = (
    db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(user.id) as { c: number }
  ).c;
  res.json({
    user,
    profile: getProfileForUser(user.id, user.role),
    unreadNotifications,
  });
});

app.get('/api/me/self-summary', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  if (user.role === 'student') {
    const myDoubts = (db.prepare('SELECT COUNT(*) as c FROM questions WHERE student_id = ?').get(user.id) as { c: number }).c;
    const myAnswered = (
      db.prepare("SELECT COUNT(*) as c FROM questions WHERE student_id = ? AND status = 'answered'").get(user.id) as { c: number }
    ).c;
    const hwDone = (
      db.prepare("SELECT COUNT(*) as c FROM homework_submissions WHERE student_id = ? AND status = 'completed'").get(user.id) as {
        c: number;
      }
    ).c;
    const hwNotDone = (
      db.prepare("SELECT COUNT(*) as c FROM homework_submissions WHERE student_id = ? AND status = 'not_done'").get(user.id) as {
        c: number;
      }
    ).c;
    const attTotal = (
      db.prepare('SELECT COUNT(*) as c FROM class_attendance WHERE student_id = ?').get(user.id) as { c: number }
    ).c;
    const attPresent = (
      db
        .prepare("SELECT COUNT(*) as c FROM class_attendance WHERE student_id = ? AND status IN ('present', 'late')")
        .get(user.id) as { c: number }
    ).c;
    const qrTotal = (db.prepare('SELECT COUNT(*) as c FROM qr_records WHERE user_id = ?').get(user.id) as { c: number }).c;
    const codingDone = (
      db.prepare("SELECT COUNT(*) as c FROM programming_progress WHERE user_id = ? AND status = 'completed'").get(user.id) as {
        c: number;
      }
    ).c;
    const myComplaints = (db.prepare('SELECT COUNT(*) as c FROM complaints WHERE user_id = ?').get(user.id) as { c: number }).c;
    const myApplicationsPending = (
      db.prepare("SELECT COUNT(*) as c FROM leave_applications WHERE student_id = ? AND status = 'pending'").get(user.id) as {
        c: number;
      }
    ).c;
    const myApplicationsAccepted = (
      db.prepare("SELECT COUNT(*) as c FROM leave_applications WHERE student_id = ? AND status = 'accepted'").get(user.id) as {
        c: number;
      }
    ).c;
    res.json({
      role: 'student',
      metrics: {
        myDoubts,
        myAnswered,
        hwDone,
        hwNotDone,
        attendancePct: attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : 100,
        attTotal,
        qrTotal,
        codingDone,
        myComplaints,
        myApplicationsPending,
        myApplicationsAccepted,
      },
    });
    return;
  }

  if (user.role === 'teacher') {
    const myAnswers = (db.prepare('SELECT COUNT(*) as c FROM answers WHERE teacher_id = ?').get(user.id) as { c: number }).c;
    const myHomework = (
      db.prepare('SELECT COUNT(*) as c FROM homework_assignments WHERE teacher_id = ?').get(user.id) as { c: number }
    ).c;
    const myResources = (
      db.prepare('SELECT COUNT(*) as c FROM learning_resources WHERE uploaded_by = ?').get(user.id) as { c: number }
    ).c;
    const myAttendanceMarked = (
      db.prepare('SELECT COUNT(*) as c FROM class_attendance WHERE marked_by = ?').get(user.id) as { c: number }
    ).c;
    const myComplaints = (db.prepare('SELECT COUNT(*) as c FROM complaints WHERE user_id = ?').get(user.id) as { c: number }).c;
    const pendingApplications = (
      db.prepare("SELECT COUNT(*) as c FROM leave_applications WHERE status = 'pending'").get() as { c: number }
    ).c;
    res.json({
      role: 'teacher',
      metrics: {
        myAnswers,
        myHomework,
        myResources,
        myAttendanceMarked,
        myComplaints,
        pendingApplications,
      },
    });
    return;
  }

  res.json({ role: user.role, metrics: {} });
});

app.patch('/api/me/profile', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const {
    fullName,
    phone,
    bio,
    faculty,
    semester,
    department,
    qualification,
    officeHours,
    subjects,
    shiftWindow,
    gateAssignment,
  } = req.body || {};

  if (typeof fullName === 'string' && fullName.trim().length >= 2) {
    db.prepare("UPDATE users SET full_name = ?, avatar_initials = ?, updated_at = datetime('now') WHERE id = ?").run(
      fullName.trim().slice(0, 80),
      getInitials(fullName),
      user.id
    );
  }

  if (user.role === 'student') {
    db.prepare(
      `UPDATE student_profiles SET
        phone = COALESCE(?, phone),
        bio = COALESCE(?, bio),
        faculty = COALESCE(?, faculty),
        semester = COALESCE(?, semester)
       WHERE user_id = ?`
    ).run(
      typeof phone === 'string' ? phone.trim().slice(0, 30) : null,
      typeof bio === 'string' ? bio.trim().slice(0, 400) : null,
      typeof faculty === 'string' && faculty.trim() ? faculty.trim().slice(0, 50) : null,
      typeof semester === 'string' && semester.trim() ? semester.trim().slice(0, 40) : null,
      user.id
    );
  } else if (user.role === 'teacher') {
    const cleanSubjectsJson = Array.isArray(subjects)
      ? JSON.stringify(
          subjects
            .filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
            .map((s) => s.trim().slice(0, 60))
            .slice(0, 15)
        )
      : null;
    db.prepare(
      `UPDATE teacher_profiles SET
        department = COALESCE(?, department),
        qualification = COALESCE(?, qualification),
        office_hours = COALESCE(?, office_hours),
        subjects_json = COALESCE(?, subjects_json)
       WHERE user_id = ?`
    ).run(
      typeof department === 'string' && department.trim() ? department.trim().slice(0, 100) : null,
      typeof qualification === 'string' ? qualification.trim().slice(0, 120) : null,
      typeof officeHours === 'string' ? officeHours.trim().slice(0, 120) : null,
      cleanSubjectsJson,
      user.id
    );
  } else if (user.role === 'staff') {
    db.prepare(
      `UPDATE staff_profiles SET
        department = COALESCE(?, department),
        shift_window = COALESCE(?, shift_window),
        gate_assignment = COALESCE(?, gate_assignment)
       WHERE user_id = ?`
    ).run(
      typeof department === 'string' && department.trim() ? department.trim().slice(0, 100) : null,
      typeof shiftWindow === 'string' ? shiftWindow.trim().slice(0, 80) : null,
      typeof gateAssignment === 'string' ? gateAssignment.trim().slice(0, 80) : null,
      user.id
    );
  }

  const updatedUser = db
    .prepare('SELECT id, full_name, email, role, is_active, is_demo, avatar_initials FROM users WHERE id = ?')
    .get(user.id) as any;

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'PROFILE_UPDATE',
    targetType: 'user',
    targetId: user.id,
    ipAddress: req.ip,
  });

  res.json({ user: updatedUser, profile: getProfileForUser(user.id, user.role) });
});

app.post('/api/me/change-password', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ error: 'Provide your current password and new password.' });
    return;
  }
  const pwCheck = validateStrongPassword(newPassword);
  if (!pwCheck.ok) {
    res.status(400).json({ error: pwCheck.error || 'New password does not meet security policy requirements.' });
    return;
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    hashPassword(newPassword),
    user.id
  );
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'PASSWORD_CHANGE',
    targetType: 'user',
    targetId: user.id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

app.get('/api/me/2fa', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const row = db.prepare('SELECT enabled, verified_at, recovery_codes_json FROM user_2fa WHERE user_id = ?').get(user.id) as
    | { enabled: number; verified_at: string; recovery_codes_json: string }
    | undefined;
  let remainingRecoveryCodes = 0;
  if (row?.recovery_codes_json) {
    try {
      remainingRecoveryCodes = JSON.parse(row.recovery_codes_json).length;
    } catch {
      remainingRecoveryCodes = 0;
    }
  }
  res.json({
    enabled: Boolean(row?.enabled === 1),
    verifiedAt: row?.verified_at || null,
    remainingRecoveryCodes,
  });
});

app.post('/api/me/2fa/setup', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const secretBase32 = generateBase32Secret();
  const otpauthUri = buildOtpAuthUri(user.email, secretBase32);
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 240, margin: 1 });

  db.prepare(
    `INSERT INTO user_2fa (user_id, secret_base32, enabled, recovery_codes_json, updated_at)
     VALUES (?, ?, 0, '[]', datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET secret_base32 = excluded.secret_base32, enabled = 0, updated_at = datetime('now')`
  ).run(user.id, secretBase32);

  res.json({ secretBase32, otpauthUri, qrDataUrl });
});

app.post('/api/me/2fa/enable', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { code } = req.body || {};
  if (typeof code !== 'string' || !code.trim()) {
    res.status(400).json({ error: 'Enter the 6-digit code from your authenticator app.' });
    return;
  }

  const row = db.prepare('SELECT secret_base32 FROM user_2fa WHERE user_id = ?').get(user.id) as
    | { secret_base32: string }
    | undefined;
  if (!row) {
    res.status(400).json({ error: 'Generate a 2FA setup QR code first.' });
    return;
  }

  if (!verifyTotpCode(row.secret_base32, code.trim())) {
    res.status(400).json({ error: 'Invalid 6-digit authenticator code. Check your device clock and try again.' });
    return;
  }

  const { plain, hashed } = generateRecoveryCodes(6);
  db.prepare(
    `UPDATE user_2fa
     SET enabled = 1, recovery_codes_json = ?, verified_at = datetime('now'), updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(JSON.stringify(hashed), user.id);

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: '2FA_ENABLED',
    targetType: 'user',
    targetId: user.id,
    details: 'Enabled RFC 6238 TOTP Two-Factor Authentication.',
    ipAddress: req.ip,
  });

  res.json({ ok: true, recoveryCodes: plain });
});

app.post('/api/me/2fa/disable', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { currentPassword, code } = req.body || {};

  const userRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
  const twoFaRow = db.prepare('SELECT secret_base32, enabled FROM user_2fa WHERE user_id = ?').get(user.id) as
    | { secret_base32: string; enabled: number }
    | undefined;

  const passwordValid = typeof currentPassword === 'string' && verifyPassword(currentPassword, userRow.password_hash);
  const codeValid =
    twoFaRow && typeof code === 'string' && verifyTotpCode(twoFaRow.secret_base32, code.trim());

  if (!passwordValid && !codeValid) {
    res.status(400).json({ error: 'Provide your current password or a valid 6-digit 2FA code to disable 2FA.' });
    return;
  }

  db.prepare('DELETE FROM user_2fa WHERE user_id = ?').run(user.id);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: '2FA_DISABLED',
    targetType: 'user',
    targetId: user.id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

app.post('/api/me/revoke-other-sessions', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const nowMs = Date.now();
  revokeAllOtherUserSessions(user.id, nowMs);
  const freshToken = createSessionToken(user, nowMs);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'SELF_ACCESS_REVOKE_OTHER_SESSIONS',
    targetType: 'user',
    targetId: user.id,
    details: 'Revoked all prior active sessions for self-access account protection.',
    ipAddress: req.ip,
  });
  res.json({
    ok: true,
    token: freshToken,
    message: 'All other active login sessions for this account have been signed out.',
  });
});

// ---------------- SECURE IMAGE UPLOADS ----------------

const ALLOWED_IMAGE_MIMES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  'image/png': {
    ext: '.png',
    magic: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  'image/jpeg': {
    ext: '.jpg',
    magic: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/webp': {
    ext: '.webp',
    magic: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  },
};

app.post('/api/uploads/images', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const { images } = req.body || {};
  if (!Array.isArray(images) || images.length === 0 || images.length > 4) {
    res.status(400).json({ error: 'Provide between 1 and 4 images.' });
    return;
  }

  const saved: Array<{ filename: string; url: string }> = [];

  for (const item of images) {
    if (!item || typeof item.dataUrl !== 'string') {
      res.status(400).json({ error: 'Invalid image payload.' });
      return;
    }
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(item.dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only PNG, JPEG, and WebP images are permitted.' });
      return;
    }
    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Each uploaded image must be 2 MB or smaller.' });
      return;
    }
    const rule = ALLOWED_IMAGE_MIMES[mime];
    if (!rule || !rule.magic(buffer)) {
      res.status(400).json({ error: 'Uploaded file signature does not match an allowed image format.' });
      return;
    }

    const filename = `${crypto.randomUUID()}${rule.ext}`;
    const dest = path.resolve(UPLOADS_DIR, filename);
    if (!dest.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.writeFileSync(dest, buffer);
    saved.push({ filename, url: `/api/uploads/${filename}` });
  }

  res.status(201).json({ files: saved });
});

app.get('/api/uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename || '');
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(safeName)) {
    res.status(400).json({ error: 'Invalid file reference.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.sendFile(resolved);
});

// ---------------- ACADEMIC DOUBTS & ANSWERS ----------------

app.get('/api/questions', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const scope = typeof req.query.scope === 'string' ? req.query.scope.trim() : '';
  const answeredBy = typeof req.query.answeredBy === 'string' ? req.query.answeredBy.trim() : '';

  const conditions: string[] = [];
  const params: any[] = [];

  if (user.role === 'student' && scope === 'mine') {
    conditions.push('q.student_id = ?');
    params.push(user.id);
  }
  if ((user.role === 'teacher' || user.role === 'admin') && answeredBy === 'mine') {
    conditions.push('EXISTS (SELECT 1 FROM answers a WHERE a.question_id = q.id AND a.teacher_id = ?)');
    params.push(user.id);
  }
  if (subject && subject !== 'All') {
    conditions.push('q.subject = ?');
    params.push(subject);
  }
  if (status && ['pending', 'answered', 'archived'].includes(status)) {
    conditions.push('q.status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push('(q.title LIKE ? OR q.body LIKE ? OR q.subject LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const questions = db
    .prepare(
      `SELECT q.*, u.full_name as student_name, sp.student_code, sp.faculty, sp.semester
       FROM questions q
       JOIN users u ON u.id = q.student_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       ${whereClause}
       ORDER BY q.created_at DESC`
    )
    .all(...params) as any[];

  const answersStmt = db.prepare(`
    SELECT a.*, u.full_name as teacher_name, tp.department as teacher_department, tp.employee_code
    FROM answers a
    JOIN users u ON u.id = a.teacher_id
    LEFT JOIN teacher_profiles tp ON tp.user_id = u.id
    WHERE a.question_id = ?
    ORDER BY a.created_at ASC
  `);

  const hydrated = questions.map((q) => ({
    ...q,
    images: JSON.parse(q.images_json || '[]'),
    answers: answersStmt.all(q.id),
  }));

  res.json({ questions: hydrated });
});

app.post('/api/questions', requireAuth, requireRole(['student', 'admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { subject, title, body, images, aiDraftAnswer, aiCategory, aiModelUsed } = req.body || {};

  if (typeof subject !== 'string' || !subject.trim()) {
    res.status(400).json({ error: 'Please select a subject.' });
    return;
  }
  if (typeof title !== 'string' || title.trim().length < 5 || title.trim().length > 180) {
    res.status(400).json({ error: 'Question title must be between 5 and 180 characters.' });
    return;
  }
  if (typeof body !== 'string' || body.trim().length < 10 || body.trim().length > 3000) {
    res.status(400).json({ error: 'Question details must be between 10 and 3000 characters.' });
    return;
  }

  const sanitizedImages: string[] = Array.isArray(images)
    ? images
        .filter((u): u is string => typeof u === 'string' && /^\/api\/uploads\/[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(u))
        .slice(0, 4)
    : [];

  const result = db
    .prepare(
      `INSERT INTO questions (student_id, subject, ai_category, title, body, images_json, status, ai_draft_answer, ai_model_used, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, 0)`
    )
    .run(
      user.id,
      subject.trim().slice(0, 80),
      typeof aiCategory === 'string' ? aiCategory.trim().slice(0, 100) : '',
      title.trim(),
      body.trim(),
      JSON.stringify(sanitizedImages),
      typeof aiDraftAnswer === 'string' ? aiDraftAnswer.slice(0, 6000) : '',
      typeof aiModelUsed === 'string' ? aiModelUsed.slice(0, 80) : ''
    );

  const qId = Number(result.lastInsertRowid);

  // Notify teachers
  const teachers = db.prepare("SELECT id FROM users WHERE role = 'teacher' AND is_active = 1").all() as { id: number }[];
  for (const t of teachers) {
    createNotification(t.id, `New Student Doubt (${subject.trim()})`, `${user.full_name} asked: "${title.trim()}"`, 'questions');
  }

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'QUESTION_CREATE',
    targetType: 'question',
    targetId: qId,
    details: `Submitted doubt in ${subject.trim()}.`,
    ipAddress: req.ip,
  });

  res.status(201).json({ id: qId });
});

app.post(
  '/api/questions/:id/answer',
  requireAuth,
  requireRole(['teacher', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const qId = Number(req.params.id);
    const { body, isAiVerified } = req.body || {};

    if (!Number.isInteger(qId) || qId <= 0) {
      res.status(400).json({ error: 'Invalid question ID.' });
      return;
    }
    if (typeof body !== 'string' || body.trim().length < 5 || body.trim().length > 5000) {
      res.status(400).json({ error: 'Answer must be between 5 and 5000 characters.' });
      return;
    }

    const question = db.prepare('SELECT id, student_id, title FROM questions WHERE id = ?').get(qId) as
      | { id: number; student_id: number; title: string }
      | undefined;
    if (!question) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    const answerId = db.transaction(() => {
      const info = db
        .prepare('INSERT INTO answers (question_id, teacher_id, body, is_ai_verified) VALUES (?, ?, ?, ?)')
        .run(qId, user.id, body.trim(), isAiVerified ? 1 : 0);
      db.prepare("UPDATE questions SET status = 'answered', updated_at = datetime('now') WHERE id = ?").run(qId);
      return Number(info.lastInsertRowid);
    })();

    createNotification(
      question.student_id,
      'Your Doubt Was Answered',
      `${user.full_name} answered "${question.title}".`,
      'questions'
    );

    logAudit({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'ANSWER_CREATE',
      targetType: 'question',
      targetId: qId,
      details: isAiVerified ? 'Posted teacher-verified response (AI draft reviewed).' : 'Posted teacher response.',
      ipAddress: req.ip,
    });

    res.status(201).json({ id: answerId });
  }
);

app.patch('/api/answers/:id', requireAuth, requireRole(['teacher', 'admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const answerId = Number(req.params.id);
  const { body, isAiVerified } = req.body || {};
  if (typeof body !== 'string' || body.trim().length < 5) {
    res.status(400).json({ error: 'Answer must be at least 5 characters.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM answers WHERE id = ?').get(answerId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Answer not found.' });
    return;
  }
  if (user.role !== 'admin' && existing.teacher_id !== user.id) {
    res.status(403).json({ error: 'You can only edit your own answers.' });
    return;
  }

  db.prepare("UPDATE answers SET body = ?, is_ai_verified = ?, updated_at = datetime('now') WHERE id = ?").run(
    body.trim(),
    isAiVerified ? 1 : 0,
    answerId
  );

  res.json({ ok: true });
});

app.delete('/api/answers/:id', requireAuth, requireRole(['teacher', 'admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const answerId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM answers WHERE id = ?').get(answerId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Answer not found.' });
    return;
  }
  if (user.role !== 'admin' && existing.teacher_id !== user.id) {
    res.status(403).json({ error: 'Only the teacher who posted this answer can delete it.' });
    return;
  }

  db.transaction(() => {
    db.prepare('DELETE FROM answers WHERE id = ?').run(answerId);
    const remaining = (
      db.prepare('SELECT COUNT(*) as c FROM answers WHERE question_id = ?').get(existing.question_id) as { c: number }
    ).c;
    if (remaining === 0) {
      db.prepare("UPDATE questions SET status = 'pending', updated_at = datetime('now') WHERE id = ?").run(existing.question_id);
    }
  })();

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'ANSWER_DELETE',
    targetType: 'answer',
    targetId: answerId,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

app.delete('/api/questions/:id', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const qId = Number(req.params.id);
  const q = db.prepare('SELECT id, student_id, status FROM questions WHERE id = ?').get(qId) as any;
  if (!q) {
    res.status(404).json({ error: 'Question not found.' });
    return;
  }
  if (user.role !== 'admin' && (q.student_id !== user.id || q.status === 'answered')) {
    res.status(403).json({ error: 'You can only delete your own unanswered questions.' });
    return;
  }
  db.prepare('DELETE FROM questions WHERE id = ?').run(qId);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'QUESTION_DELETE',
    targetType: 'question',
    targetId: qId,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

// ---------------- NOTICES ----------------

app.get('/api/notices', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const conditions: string[] = [];
  const params: any[] = [];

  if (user.role !== 'admin') {
    conditions.push("(n.target_role = 'all' OR n.target_role = ?)");
    params.push(user.role);
  }
  if (category && category !== 'All') {
    conditions.push('n.category = ?');
    params.push(category);
  }
  if (search) {
    conditions.push('(n.title LIKE ? OR n.content LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const notices = db
    .prepare(
      `SELECT n.*, u.full_name as author_name, u.role as author_role
       FROM notices n
       JOIN users u ON u.id = n.published_by
       ${where}
       ORDER BY n.is_pinned DESC, n.created_at DESC`
    )
    .all(...params);

  res.json({ notices });
});

app.post(
  '/api/notices',
  requireAuth,
  requireRole(['teacher', 'staff', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { title, category, priority, targetRole, content, eventDate, isPinned } = req.body || {};

    const validCategories = ['Exam', 'Routine', 'Holiday', 'Event', 'Workshop', 'Program', 'Operational'];
    const validPriorities = ['normal', 'important', 'urgent'];
    const validTargets = ['all', 'student', 'teacher', 'staff'];

    if (typeof title !== 'string' || title.trim().length < 4) {
      res.status(400).json({ error: 'Notice title must be at least 4 characters.' });
      return;
    }
    if (!validCategories.includes(category)) {
      res.status(400).json({ error: 'Invalid notice category.' });
      return;
    }
    if (typeof content !== 'string' || content.trim().length < 10) {
      res.status(400).json({ error: 'Notice content must be at least 10 characters.' });
      return;
    }

    const safePriority = validPriorities.includes(priority) ? priority : 'normal';
    const safeTarget = validTargets.includes(targetRole) ? targetRole : 'all';

    const info = db
      .prepare(
        `INSERT INTO notices (title, category, priority, target_role, content, published_by, event_date, is_pinned, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        title.trim().slice(0, 160),
        category,
        safePriority,
        safeTarget,
        content.trim().slice(0, 4000),
        user.id,
        typeof eventDate === 'string' ? eventDate.slice(0, 30) : '',
        isPinned && user.role === 'admin' ? 1 : 0
      );

    const nId = Number(info.lastInsertRowid);
    syncNoticeToPg({
      title: title.trim().slice(0, 160),
      category,
      priority: safePriority,
      targetRole: safeTarget,
      content: content.trim().slice(0, 4000),
      eventDate: typeof eventDate === 'string' ? eventDate.slice(0, 30) : '',
      authorUid: user.email,
      authorName: user.full_name,
      isPinned: Boolean(isPinned && user.role === 'admin'),
    }).catch((err) => console.error('Cloud SQL notice sync warning:', err));

    logAudit({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'NOTICE_PUBLISH',
      targetType: 'notice',
      targetId: nId,
      details: `Published [${category}] notice: ${title.trim()}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ id: nId });
  }
);

app.patch('/api/notices/:id', requireAuth, requireRole(['admin', 'staff', 'teacher']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const nId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM notices WHERE id = ?').get(nId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Notice not found.' });
    return;
  }
  if (user.role !== 'admin' && existing.published_by !== user.id) {
    res.status(403).json({ error: 'Only admins or the author can modify this notice.' });
    return;
  }

  const { isPinned, title, content } = req.body || {};
  db.prepare(
    `UPDATE notices SET
      title = COALESCE(?, title),
      content = COALESCE(?, content),
      is_pinned = COALESCE(?, is_pinned),
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    typeof title === 'string' && title.trim() ? title.trim() : null,
    typeof content === 'string' && content.trim() ? content.trim() : null,
    typeof isPinned === 'boolean' ? (isPinned ? 1 : 0) : null,
    nId
  );

  res.json({ ok: true });
});

app.delete('/api/notices/:id', requireAuth, requireRole(['admin', 'staff', 'teacher']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const nId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM notices WHERE id = ?').get(nId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Notice not found.' });
    return;
  }
  if (user.role !== 'admin' && existing.published_by !== user.id) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }
  db.prepare('DELETE FROM notices WHERE id = ?').run(nId);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'NOTICE_DELETE',
    targetType: 'notice',
    targetId: nId,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

// ---------------- KNOWLEDGE LIBRARY RESOURCES ----------------

app.get('/api/resources', requireAuth, (req: AuthenticatedRequest, res) => {
  const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const conditions: string[] = [];
  const params: any[] = [];

  if (subject && subject !== 'All') {
    conditions.push('r.subject = ?');
    params.push(subject);
  }
  if (category && category !== 'All') {
    conditions.push('r.category = ?');
    params.push(category);
  }
  if (search) {
    conditions.push('(r.title LIKE ? OR r.subject LIKE ? OR r.description LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const resources = db
    .prepare(
      `SELECT r.*, u.full_name as uploaded_by_name
       FROM learning_resources r
       JOIN users u ON u.id = r.uploaded_by
       ${where}
       ORDER BY r.created_at DESC`
    )
    .all(...params);

  res.json({ resources });
});

app.post('/api/resources', requireAuth, requireRole(['teacher', 'admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { title, subject, category, faculty, semester, description, contentSummary, fileName } = req.body || {};

  const validCategories = ['Notes', 'Slides', 'Lab Manual', 'Past Paper', 'Reference'];
  if (typeof title !== 'string' || title.trim().length < 4) {
    res.status(400).json({ error: 'Resource title must be at least 4 characters.' });
    return;
  }
  if (typeof subject !== 'string' || !subject.trim()) {
    res.status(400).json({ error: 'Subject is required.' });
    return;
  }
  if (!validCategories.includes(category)) {
    res.status(400).json({ error: 'Invalid resource category.' });
    return;
  }
  if (typeof description !== 'string' || description.trim().length < 10) {
    res.status(400).json({ error: 'Description must be at least 10 characters.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO learning_resources (title, subject, category, faculty, semester, description, content_url_or_summary, file_name, uploaded_by, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      title.trim().slice(0, 160),
      subject.trim().slice(0, 80),
      category,
      typeof faculty === 'string' && faculty.trim() ? faculty.trim() : 'BSc.CSIT',
      typeof semester === 'string' && semester.trim() ? semester.trim() : 'All Semesters',
      description.trim().slice(0, 1000),
      typeof contentSummary === 'string' && contentSummary.trim() ? contentSummary.trim().slice(0, 6000) : description.trim(),
      typeof fileName === 'string' ? fileName.trim().slice(0, 120) : '',
      user.id
    );

  const rId = Number(info.lastInsertRowid);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'RESOURCE_CREATE',
    targetType: 'resource',
    targetId: rId,
    details: `Uploaded ${category}: ${title.trim()}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ id: rId });
});

app.post('/api/resources/:id/view', requireAuth, (req, res) => {
  const rId = Number(req.params.id);
  db.prepare('UPDATE learning_resources SET views_count = views_count + 1 WHERE id = ?').run(rId);
  res.json({ ok: true });
});

app.delete('/api/resources/:id', requireAuth, requireRole(['teacher', 'admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const rId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM learning_resources WHERE id = ?').get(rId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }
  if (user.role !== 'admin' && existing.uploaded_by !== user.id) {
    res.status(403).json({ error: 'Only admins or the uploader can delete this resource.' });
    return;
  }
  db.prepare('DELETE FROM learning_resources WHERE id = ?').run(rId);
  res.json({ ok: true });
});

// ---------------- SMART CAMPUS QR SYSTEM ----------------

app.get('/api/qr/tokens', requireAuth, async (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT t.*, u.full_name as creator_name
       FROM qr_tokens t
       JOIN users u ON u.id = t.created_by
       WHERE t.is_active = 1 AND t.expires_at > datetime('now')
       ORDER BY t.created_at DESC LIMIT 12`
    )
    .all() as any[];

  const forwardedProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  const forwardedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  const configuredAppUrl =
    process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')
      ? process.env.APP_URL.replace(/\/$/, '')
      : '';
  const baseUrl = forwardedHost ? `${forwardedProto}://${forwardedHost}` : configuredAppUrl || 'http://localhost:3000';

  const enriched = await Promise.all(
    rows.map(async (row) => {
      const scanUrl = `${baseUrl}/?qr=${encodeURIComponent(row.code)}`;
      const dataUrl = await QRCode.toDataURL(scanUrl, {
        width: 240,
        margin: 2,
        color: { dark: '#060D1A', light: '#FFFFFF' },
      });
      return { ...row, scanUrl, qrDataUrl: dataUrl };
    })
  );

  res.json({ tokens: enriched });
});

app.post('/api/qr/tokens', requireAuth, requireRole(['staff', 'admin']), mutationLimiter, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { gateName, eventType, validHours } = req.body || {};
  if (typeof gateName !== 'string' || !gateName.trim()) {
    res.status(400).json({ error: 'Gate or checkpoint name is required.' });
    return;
  }
  if (!['entry', 'exit'].includes(eventType)) {
    res.status(400).json({ error: 'Event type must be entry or exit.' });
    return;
  }

  const hours = Math.min(Math.max(Number(validHours) || 8, 1), 72);
  const gateSlug = gateName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .slice(0, 16);
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const code = `MEGA-${gateSlug}-${eventType.toUpperCase()}-${randomSuffix}`;

  const info = db
    .prepare(
      `INSERT INTO qr_tokens (code, gate_name, event_type, created_by, expires_at, is_active)
       VALUES (?, ?, ?, ?, datetime('now', '+' || ? || ' hours'), 1)`
    )
    .run(code, gateName.trim().slice(0, 60), eventType, user.id, hours);

  const id = Number(info.lastInsertRowid);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'QR_TOKEN_CREATE',
    targetType: 'qr_token',
    targetId: id,
    details: `Generated ${eventType} QR for ${gateName.trim()} (${code}).`,
    ipAddress: req.ip,
  });

  res.status(201).json({ id, code });
});

app.patch('/api/qr/tokens/:id/deactivate', requireAuth, requireRole(['staff', 'admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const id = Number(req.params.id);
  db.prepare('UPDATE qr_tokens SET is_active = 0 WHERE id = ?').run(id);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'QR_TOKEN_DEACTIVATE',
    targetType: 'qr_token',
    targetId: id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

app.post('/api/qr/scan', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { rawInput } = req.body || {};
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    res.status(400).json({ error: 'QR code value is required.' });
    return;
  }

  let parsedCode = rawInput.trim();
  if (parsedCode.startsWith('{')) {
    try {
      const obj = JSON.parse(parsedCode);
      if (obj && typeof obj.code === 'string') {
        parsedCode = obj.code.trim();
      }
    } catch {
      // treat as raw code string
    }
  } else if (parsedCode.includes('qr=') || parsedCode.startsWith('http://') || parsedCode.startsWith('https://')) {
    try {
      const parsedUrl = new URL(parsedCode, 'http://localhost');
      const qrParam = parsedUrl.searchParams.get('qr');
      if (qrParam && qrParam.trim()) {
        parsedCode = qrParam.trim();
      }
    } catch {
      // treat as raw code string
    }
  }

  const tokenRow = db
    .prepare("SELECT * FROM qr_tokens WHERE code = ? AND is_active = 1 AND expires_at > datetime('now')")
    .get(parsedCode) as any;

  if (!tokenRow) {
    logAudit({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'QR_SCAN_REJECTED',
      targetType: 'qr_token',
      details: `Attempted scan with invalid or expired QR code: ${parsedCode.slice(0, 60)}`,
      ipAddress: req.ip,
    });
    res.status(400).json({ error: 'Invalid or expired campus QR code.' });
    return;
  }

  // Duplicate-scan protection window
  const windowRow = db.prepare("SELECT value FROM system_settings WHERE key = 'qr_duplicate_window_minutes'").get() as
    | { value: string }
    | undefined;
  const dupMinutes = Math.max(Number(windowRow?.value) || 10, 1);

  const recentDup = db
    .prepare(
      `SELECT id, scanned_at FROM qr_records
       WHERE user_id = ? AND event_type = ? AND status != 'rejected'
       AND scanned_at > datetime('now', '-' || ? || ' minutes')
       ORDER BY scanned_at DESC LIMIT 1`
    )
    .get(user.id, tokenRow.event_type, dupMinutes) as { id: number; scanned_at: string } | undefined;

  if (recentDup) {
    res.status(409).json({
      error: `Duplicate scan blocked: a ${tokenRow.event_type} scan was already recorded within the last ${dupMinutes} minutes.`,
    });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO qr_records (user_id, qr_token_id, gate_name, event_type, status, is_demo)
       VALUES (?, ?, ?, ?, 'pending_verification', ?)`
    )
    .run(user.id, tokenRow.id, tokenRow.gate_name, tokenRow.event_type, user.is_demo ? 1 : 0);

  const recId = Number(info.lastInsertRowid);
  const sp = db.prepare('SELECT student_code, faculty, semester FROM student_profiles WHERE user_id = ?').get(user.id) as
    | { student_code: string; faculty: string; semester: string }
    | undefined;
  syncAttendanceRecordToPg({
    userUid: user.email,
    studentName: user.full_name,
    studentCode: sp?.student_code || '',
    subjectOrGate: tokenRow.gate_name,
    eventType: tokenRow.event_type,
    status: 'pending_verification',
    note: 'Awaiting staff verification.',
    recordedBy: user.full_name,
  }).catch((err) => console.error('Cloud SQL QR attendance sync warning:', err));

  // Notify active staff
  const staffList = db.prepare("SELECT id FROM users WHERE role = 'staff' AND is_active = 1").all() as { id: number }[];
  for (const s of staffList) {
    createNotification(
      s.id,
      'QR Scan Awaiting Verification',
      `${user.full_name}${sp?.faculty ? ` (${sp.faculty})` : ''} scanned ${tokenRow.event_type.toUpperCase()} at ${tokenRow.gate_name}.`,
      'verification'
    );
  }

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'QR_SCAN_RECORDED',
    targetType: 'qr_record',
    targetId: recId,
    details: `Scanned ${tokenRow.event_type} at ${tokenRow.gate_name} (status: pending_verification).`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    id: recId,
    status: 'pending_verification',
    gateName: tokenRow.gate_name,
    eventType: tokenRow.event_type,
    faculty: sp?.faculty || '',
    studentCode: sp?.student_code || '',
    message: `${tokenRow.event_type.toUpperCase()} recorded at ${tokenRow.gate_name}${sp?.faculty ? ` (${sp.faculty})` : ''}. Awaiting staff verification.`,
  });
});

app.get('/api/qr/records', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const faculty = typeof req.query.faculty === 'string' ? req.query.faculty.trim() : '';
  const eventType = typeof req.query.eventType === 'string' ? req.query.eventType.trim() : '';

  const conditions: string[] = [];
  const params: any[] = [];

  if (user.role === 'student' || user.role === 'teacher') {
    conditions.push('r.user_id = ?');
    params.push(user.id);
  }
  if (status && ['pending_verification', 'verified', 'corrected', 'rejected'].includes(status)) {
    conditions.push('r.status = ?');
    params.push(status);
  }
  if (faculty && faculty !== 'All') {
    conditions.push('sp.faculty = ?');
    params.push(faculty);
  }
  if (eventType && ['entry', 'exit'].includes(eventType)) {
    conditions.push('r.event_type = ?');
    params.push(eventType);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const records = db
    .prepare(
      `SELECT r.*, u.full_name as user_name, u.email as user_email, u.role as user_role,
              sp.student_code, sp.faculty, sp.semester,
              v.full_name as verified_by_name
       FROM qr_records r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN users v ON v.id = r.verified_by
       ${where}
       ORDER BY r.scanned_at DESC LIMIT 120`
    )
    .all(...params);

  res.json({ records });
});

app.patch(
  '/api/qr/records/:id/verify',
  requireAuth,
  requireRole(['staff', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const actor = req.user!;
    const recId = Number(req.params.id);
    const { action, gateName, eventType, correctionNote } = req.body || {};

    if (!['verified', 'corrected', 'rejected'].includes(action)) {
      res.status(400).json({ error: 'Action must be verified, corrected, or rejected.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM qr_records WHERE id = ?').get(recId) as any;
    if (!existing) {
      res.status(404).json({ error: 'QR record not found.' });
      return;
    }

    if (action === 'corrected' && (typeof correctionNote !== 'string' || correctionNote.trim().length < 5)) {
      res.status(400).json({ error: 'A correction note (min 5 characters) is required when correcting a record.' });
      return;
    }

    const nextGate = typeof gateName === 'string' && gateName.trim() ? gateName.trim() : existing.gate_name;
    const nextEvent = ['entry', 'exit'].includes(eventType) ? eventType : existing.event_type;

    db.prepare(
      `UPDATE qr_records
       SET status = ?, gate_name = ?, event_type = ?, verified_by = ?, verified_at = datetime('now'), correction_note = ?
       WHERE id = ?`
    ).run(action, nextGate, nextEvent, actor.id, typeof correctionNote === 'string' ? correctionNote.trim() : '', recId);

    const recordOwner = db
      .prepare(
        `SELECT u.email, u.full_name, sp.student_code
         FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id = ?`
      )
      .get(existing.user_id) as { email: string; full_name: string; student_code?: string } | undefined;

    if (recordOwner) {
      syncAttendanceRecordToPg({
        userUid: recordOwner.email,
        studentName: recordOwner.full_name,
        studentCode: recordOwner.student_code || '',
        subjectOrGate: nextGate,
        eventType: nextEvent,
        status: action,
        note: typeof correctionNote === 'string' ? correctionNote.trim() : `Marked ${action} by ${actor.full_name}`,
        recordedBy: actor.full_name,
      }).catch((err) => console.error('Cloud SQL QR verify sync warning:', err));
    }

    createNotification(
      existing.user_id,
      `Campus QR Record ${action.charAt(0).toUpperCase() + action.slice(1)}`,
      `Your ${nextEvent} scan at ${nextGate} was marked "${action}" by ${actor.full_name}.`,
      'records'
    );

    logAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: `QR_RECORD_${action.toUpperCase()}`,
      targetType: 'qr_record',
      targetId: recId,
      details: correctionNote ? `Note: ${correctionNote}` : `Marked ${action} at ${nextGate}.`,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

// ---------------- NOTIFICATIONS & DIRECTORY ----------------

app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user!.id);
  res.json({ notifications });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

app.get('/api/students/directory', requireAuth, requireRole(['staff', 'teacher', 'admin']), (_req, res) => {
  const students = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.is_demo, sp.student_code, sp.faculty, sp.semester, sp.batch_year, sp.phone
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.role = 'student'
       ORDER BY u.full_name ASC`
    )
    .all();
  res.json({ students });
});

// ---------------- ADMINISTRATOR PANEL ----------------

app.get('/api/admin/users', requireAuth, requireRole(['admin']), (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.role, u.is_active, u.is_demo, u.avatar_initials, u.created_at,
              sp.student_code, sp.faculty, sp.semester,
              tp.employee_code, tp.department as teacher_department,
              st.staff_code, st.department as staff_department, st.gate_assignment
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN teacher_profiles tp ON tp.user_id = u.id
       LEFT JOIN staff_profiles st ON st.user_id = u.id
       ORDER BY u.id ASC`
    )
    .all();
  res.json({ users });
});

app.post('/api/admin/users', requireAuth, requireRole(['admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const { fullName, email, password, role, faculty, semester, department, institutionalCode } = req.body || {};

  if (typeof fullName !== 'string' || fullName.trim().length < 2) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Valid email is required.' });
    return;
  }
  const pwCheck = validateStrongPassword(password);
  if (!pwCheck.ok) {
    res.status(400).json({ error: pwCheck.error || 'Password does not meet security policy requirements.' });
    return;
  }
  if (!['student', 'teacher', 'staff', 'admin'].includes(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }

  const normalized = email.trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(normalized)) {
    res.status(409).json({ error: 'Email already registered.' });
    return;
  }

  const customCode = role !== 'admin' ? normalizeInstitutionalCode(institutionalCode) : '';
  if (customCode) {
    if (!isValidInstitutionalCode(customCode)) {
      res.status(400).json({ error: 'Institutional ID must be 3-32 characters (letters, numbers, hyphens, underscores).' });
      return;
    }
    if (isInstitutionalCodeTaken(customCode)) {
      res.status(409).json({ error: 'This Student, Teacher, or Staff ID is already in use.' });
      return;
    }
  }

  const uid = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO users (full_name, email, password_hash, role, is_active, is_demo, avatar_initials)
         VALUES (?, ?, ?, ?, 1, 0, ?)`
      )
      .run(fullName.trim(), normalized, hashPassword(password), role, getInitials(fullName));
    const id = Number(info.lastInsertRowid);

    if (role === 'student') {
      db.prepare(
        `INSERT INTO student_profiles (user_id, student_code, faculty, semester, batch_year)
         VALUES (?, ?, ?, ?, '2083 BS')`
      ).run(id, customCode || `MC-2026-${String(id).padStart(4, '0')}`, faculty || 'BSc.CSIT', semester || '1st Semester');
    } else if (role === 'teacher') {
      db.prepare(
        `INSERT INTO teacher_profiles (user_id, employee_code, department, subjects_json)
         VALUES (?, ?, ?, '[]')`
      ).run(id, customCode || `MC-FAC-${String(id).padStart(4, '0')}`, department || 'Computer Science');
    } else if (role === 'staff') {
      db.prepare(
        `INSERT INTO staff_profiles (user_id, staff_code, department)
         VALUES (?, ?, ?)`
      ).run(id, customCode || `MC-STF-${String(id).padStart(4, '0')}`, department || 'Campus Operations');
    }
    return id;
  })();

  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ADMIN_USER_CREATE',
    targetType: 'user',
    targetId: uid,
    details: `Created ${role} user ${normalized}${customCode ? ` (${customCode})` : ''}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ id: uid });
});

app.patch('/api/admin/users/:id', requireAuth, requireRole(['admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const targetId = Number(req.params.id);
  const { isActive, role, resetPassword, institutionalCode } = req.body || {};

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as any;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (target.id === actor.id && isActive === false) {
    res.status(400).json({ error: 'Administrators cannot deactivate their own active session account.' });
    return;
  }

  const normalizedCode = normalizeInstitutionalCode(institutionalCode);
  if (normalizedCode) {
    if (!isValidInstitutionalCode(normalizedCode)) {
      res.status(400).json({ error: 'Institutional ID must be 3-32 characters (letters, numbers, hyphens, underscores).' });
      return;
    }
    if (isInstitutionalCodeTaken(normalizedCode, targetId)) {
      res.status(409).json({ error: 'This Student, Teacher, or Staff ID is already assigned to another user.' });
      return;
    }
  }

  const effectiveRole: UserRole =
    role && ['student', 'teacher', 'staff', 'admin'].includes(role) ? role : target.role;

  if (typeof isActive === 'boolean') {
    db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(isActive ? 1 : 0, targetId);
  }
  if (role && ['student', 'teacher', 'staff', 'admin'].includes(role) && role !== target.role) {
    db.transaction(() => {
      db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(role, targetId);
      if (role === 'student') {
        const exists = db.prepare('SELECT 1 FROM student_profiles WHERE user_id = ?').get(targetId);
        if (!exists) {
          db.prepare(
            `INSERT INTO student_profiles (user_id, student_code, faculty, semester, batch_year)
             VALUES (?, ?, 'BSc.CSIT', '1st Semester', '2083 BS')`
          ).run(targetId, normalizedCode || `MC-2026-${String(targetId).padStart(4, '0')}`);
        }
      } else if (role === 'teacher') {
        const exists = db.prepare('SELECT 1 FROM teacher_profiles WHERE user_id = ?').get(targetId);
        if (!exists) {
          db.prepare(
            `INSERT INTO teacher_profiles (user_id, employee_code, department, subjects_json)
             VALUES (?, ?, 'Computer Science', '[]')`
          ).run(targetId, normalizedCode || `MC-FAC-${String(targetId).padStart(4, '0')}`);
        }
      } else if (role === 'staff') {
        const exists = db.prepare('SELECT 1 FROM staff_profiles WHERE user_id = ?').get(targetId);
        if (!exists) {
          db.prepare(
            `INSERT INTO staff_profiles (user_id, staff_code, department)
             VALUES (?, ?, 'Campus Operations')`
          ).run(targetId, normalizedCode || `MC-STF-${String(targetId).padStart(4, '0')}`);
        }
      }
    })();
  }
  if (normalizedCode) {
    if (effectiveRole === 'student') {
      db.prepare('UPDATE student_profiles SET student_code = ? WHERE user_id = ?').run(normalizedCode, targetId);
    } else if (effectiveRole === 'teacher') {
      db.prepare('UPDATE teacher_profiles SET employee_code = ? WHERE user_id = ?').run(normalizedCode, targetId);
    } else if (effectiveRole === 'staff') {
      db.prepare('UPDATE staff_profiles SET staff_code = ? WHERE user_id = ?').run(normalizedCode, targetId);
    }
  }
  if (typeof resetPassword === 'string' && resetPassword.length > 0) {
    const pwCheck = validateStrongPassword(resetPassword);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error || 'Password does not meet security policy requirements.' });
      return;
    }
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      hashPassword(resetPassword),
      targetId
    );
  }

  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ADMIN_USER_UPDATE',
    targetType: 'user',
    targetId,
    details: `Updated user ${target.email} (active=${isActive ?? target.is_active}, role=${effectiveRole}${normalizedCode ? `, id=${normalizedCode}` : ''}${resetPassword ? ', password reset' : ''}).`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

app.get('/api/admin/analytics', requireAuth, requireRole(['admin', 'teacher', 'staff']), (_req, res) => {
  const usersByRole = db.prepare('SELECT role, COUNT(*) as count FROM users GROUP BY role').all();
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const activeUsers = (db.prepare('SELECT COUNT(*) as c FROM users WHERE is_active = 1').get() as { c: number }).c;

  const questionsByStatus = db.prepare('SELECT status, COUNT(*) as count FROM questions GROUP BY status').all();
  const questionsBySubject = db
    .prepare('SELECT subject, COUNT(*) as count FROM questions GROUP BY subject ORDER BY count DESC LIMIT 8')
    .all();

  const noticesByCategory = db.prepare('SELECT category, COUNT(*) as count FROM notices GROUP BY category ORDER BY count DESC').all();
  const resourcesTop = db
    .prepare('SELECT title, subject, category, views_count FROM learning_resources ORDER BY views_count DESC LIMIT 6')
    .all();

  const qrByStatus = db.prepare('SELECT status, COUNT(*) as count FROM qr_records GROUP BY status').all();
  const qrDaily = db
    .prepare(
      `SELECT date(scanned_at) as day,
              SUM(CASE WHEN event_type = 'entry' THEN 1 ELSE 0 END) as entries,
              SUM(CASE WHEN event_type = 'exit' THEN 1 ELSE 0 END) as exits
       FROM qr_records
       GROUP BY date(scanned_at)
       ORDER BY day ASC LIMIT 14`
    )
    .all();

  res.json({
    totals: {
      totalUsers,
      activeUsers,
      totalQuestions: (db.prepare('SELECT COUNT(*) as c FROM questions').get() as { c: number }).c,
      totalAnswers: (db.prepare('SELECT COUNT(*) as c FROM answers').get() as { c: number }).c,
      totalNotices: (db.prepare('SELECT COUNT(*) as c FROM notices').get() as { c: number }).c,
      totalResources: (db.prepare('SELECT COUNT(*) as c FROM learning_resources').get() as { c: number }).c,
      totalQrRecords: (db.prepare('SELECT COUNT(*) as c FROM qr_records').get() as { c: number }).c,
      pendingVerifications: (
        db.prepare("SELECT COUNT(*) as c FROM qr_records WHERE status = 'pending_verification'").get() as { c: number }
      ).c,
    },
    usersByRole,
    questionsByStatus,
    questionsBySubject,
    noticesByCategory,
    resourcesTop,
    qrByStatus,
    qrDaily,
  });
});

app.get('/api/admin/audit-logs', requireAuth, requireRole(['admin']), (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 120').all();
  res.json({ logs });
});

app.get('/api/admin/settings', requireAuth, requireRole(['admin']), (_req, res) => {
  const rows = db.prepare('SELECT key, value, updated_at FROM system_settings ORDER BY key ASC').all();
  res.json({ settings: rows });
});

app.patch('/api/admin/settings', requireAuth, requireRole(['admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const { settings } = req.body || {};
  if (!settings || typeof settings !== 'object') {
    res.status(400).json({ error: 'Settings payload is required.' });
    return;
  }

  const allowedKeys = [
    'campus_name',
    'academic_session',
    'qr_duplicate_window_minutes',
    'allow_student_registration',
    'ai_doubt_assist_enabled',
    'enforce_https_redirect',
    'cloudflare_protection_mode',
    'firewall_enabled',
    'firewall_rate_limit_rpm',
    'strong_password_policy',
    'require_2fa_for_privileged',
    'admin_contact_email',
    'admin_contact_phone',
    'admin_emergency_phone',
    'admin_office_hours',
    'admin_office_location',
  ];

  const stmt = db.prepare(
    `INSERT INTO system_settings (key, value, updated_by, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
  );

  for (const [key, val] of Object.entries(settings)) {
    if (allowedKeys.includes(key)) {
      stmt.run(key, String(val).slice(0, 120), actor.id);
    }
  }

  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SETTINGS_UPDATE',
    targetType: 'system_settings',
    details: `Updated keys: ${Object.keys(settings).filter((k) => allowedKeys.includes(k)).join(', ')}`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

app.get('/api/admin/security/overview', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
  const ctx = getClientSecurityContext(req);
  const events = db.prepare('SELECT * FROM firewall_events ORDER BY id DESC LIMIT 40').all();
  const blockedIps = db.prepare('SELECT * FROM firewall_blocked_ips ORDER BY created_at DESC').all();
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users WHERE is_active = 1').get() as { c: number }).c;
  const usersWith2fa = (db.prepare('SELECT COUNT(*) as c FROM user_2fa WHERE enabled = 1').get() as { c: number }).c;
  const blockedCount24h = (
    db.prepare("SELECT COUNT(*) as c FROM firewall_events WHERE created_at >= datetime('now', '-24 hours')").get() as {
      c: number;
    }
  ).c;

  res.json({
    transport: {
      protocol: ctx.protocol,
      httpsEnforced: getSecuritySetting('enforce_https_redirect', 'true') !== 'false',
      hstsActive: ctx.protocol === 'https',
    },
    cloudflare: {
      detected: ctx.isCloudflare,
      mode: getSecuritySetting('cloudflare_protection_mode', 'standard'),
      cfRay: ctx.cfRay || null,
      cfCountry: ctx.cfCountry || null,
      clientIp: ctx.clientIp,
    },
    firewall: {
      enabled: getSecuritySetting('firewall_enabled', 'true') !== 'false',
      rateLimitRpm: Number(getSecuritySetting('firewall_rate_limit_rpm', '180')) || 180,
      blockedCount24h,
      blockedIps,
      events,
    },
    authHardening: {
      strongPasswordPolicy: getSecuritySetting('strong_password_policy', 'true') !== 'false',
      require2faPrivileged: getSecuritySetting('require_2fa_for_privileged', 'false') === 'true',
      totalUsers,
      usersWith2fa,
    },
  });
});

app.post('/api/admin/security/firewall/block', requireAuth, requireRole(['admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const { ip, reason, minutes } = req.body || {};
  if (typeof ip !== 'string' || ip.trim().length < 3 || ip.trim().length > 64) {
    res.status(400).json({ error: 'Valid IP address is required.' });
    return;
  }
  const cleanIp = ip.trim();
  if (cleanIp === '127.0.0.1' || cleanIp === '::1') {
    res.status(400).json({ error: 'Loopback localhost cannot be blocked.' });
    return;
  }
  blockIpAddress(cleanIp, typeof reason === 'string' && reason.trim() ? reason.trim() : 'Blocked manually by administrator', actor.id, Number(minutes) || undefined);
  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'WAF_IP_BLOCK',
    targetType: 'firewall',
    details: `Blocked IP ${cleanIp}`,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

app.delete('/api/admin/security/firewall/unblock', requireAuth, requireRole(['admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const ip = typeof req.query.ip === 'string' ? req.query.ip.trim() : '';
  if (!ip) {
    res.status(400).json({ error: 'IP address is required.' });
    return;
  }
  unblockIpAddress(ip);
  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'WAF_IP_UNBLOCK',
    targetType: 'firewall',
    details: `Unblocked IP ${ip}`,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

app.get('/api/admin/backups', requireAuth, requireRole(['admin']), (_req, res) => {
  res.json({ backups: listServerBackups() });
});

app.post('/api/admin/backups/create', requireAuth, requireRole(['admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const created = createServerBackupSnapshot(actor, req.ip);
  res.status(201).json({ backup: created });
});

app.post('/api/admin/backups/:filename/verify', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
  const filename = String(req.params.filename || '');
  const result = verifyServerBackup(filename);
  res.json(result);
});

app.get('/api/admin/backups/:filename/download', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
  const filename = String(req.params.filename || '');
  const fullPath = resolveSafeBackupPath(filename);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Backup file not found.' });
    return;
  }
  res.download(fullPath, filename);
});

app.get('/api/admin/backup', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const snapshot = buildSanitizedDatabaseSnapshot();

  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DATABASE_BACKUP_EXPORT',
    targetType: 'database',
    details: 'Exported sanitized JSON database snapshot.',
    ipAddress: req.ip,
  });

  res.setHeader('Content-Disposition', `attachment; filename="mega-one-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(snapshot);
});

// ---------------- AI INTELLIGENCE MODULE ----------------

app.get('/api/ai/status', requireAuth, (_req, res) => {
  const configured = isGeminiConfigured();
  res.json({
    configured,
    model: configured ? 'gemini-4-hydrogen' : null,
    mode: configured ? 'gemini' : 'local-index',
  });
});

app.post('/api/ai/doubt-assist', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
  const { subject, title, body, imageFilenames } = req.body || {};
  if (typeof subject !== 'string' || typeof title !== 'string' || typeof body !== 'string' || !body.trim()) {
    res.status(400).json({ error: 'Subject, title, and question details are required.' });
    return;
  }

  const setting = db.prepare("SELECT value FROM system_settings WHERE key = 'ai_doubt_assist_enabled'").get() as
    | { value: string }
    | undefined;
  if (setting && setting.value === 'false') {
    res.status(403).json({ error: 'AI Doubt Assistant is currently disabled by campus administration.' });
    return;
  }

  try {
    const result = await generateDoubtAssist({
      subject: subject.trim(),
      title: title.trim(),
      body: body.trim(),
      imageFilenames: Array.isArray(imageFilenames) ? imageFilenames : [],
    });
    res.json(result);
  } catch (err: any) {
    console.error('Gemini doubt assist error:', err);
    const status = err?.status || 502;
    res.status(status >= 400 && status < 600 ? status : 502).json({
      error: err?.message || 'AI service encountered an error. You can still submit your doubt directly to faculty.',
    });
  }
});

app.post('/api/ai/smart-search', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
  const { query } = req.body || {};
  if (typeof query !== 'string' || query.trim().length < 2) {
    res.status(400).json({ error: 'Search query must be at least 2 characters.' });
    return;
  }
  try {
    const result = await runSmartCampusSearch(query.trim());
    res.json(result);
  } catch (err: any) {
    console.error('Gemini smart search error:', err);
    res.status(502).json({ error: err?.message || 'Smart search failed.' });
  }
});

app.post('/api/ai/recommendations', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sp = db.prepare('SELECT faculty, semester FROM student_profiles WHERE user_id = ?').get(user.id) as
    | { faculty: string; semester: string }
    | undefined;
  const recentSubjects = (
    db.prepare('SELECT DISTINCT subject FROM questions WHERE student_id = ? ORDER BY created_at DESC LIMIT 5').all(user.id) as {
      subject: string;
    }[]
  ).map((r) => r.subject);

  try {
    const result = await generateStudyRecommendations({
      faculty: sp?.faculty || 'BSc.CSIT',
      semester: sp?.semester || '5th Semester',
      recentSubjects,
    });
    res.json(result);
  } catch (err: any) {
    console.error('Gemini recommendations error:', err);
    res.status(502).json({ error: err?.message || 'Failed to generate recommendations.' });
  }
});

// ---------------- COMPLAINT REGISTRATION ----------------

app.get('/api/complaints', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  const conditions: string[] = [];
  const params: any[] = [];

  if (user.role === 'student' || user.role === 'teacher') {
    conditions.push('c.user_id = ?');
    params.push(user.id);
  }
  if (status && ['submitted', 'under_review', 'resolved', 'dismissed'].includes(status)) {
    conditions.push('c.status = ?');
    params.push(status);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT c.*, u.full_name as reporter_name, u.role as reporter_role, h.full_name as handler_name
       FROM complaints c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN users h ON h.id = c.handled_by
       ${where}
       ORDER BY c.created_at DESC`
    )
    .all(...params) as any[];

  // Respect anonymity for non-admin viewers while allowing admin accountability
  const complaints = rows.map((r) => ({
    ...r,
    reporter_name: r.is_anonymous && user.role !== 'admin' ? 'Anonymous Campus Member' : r.reporter_name,
  }));

  res.json({ complaints });
});

app.post('/api/complaints', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { category, title, description, priority, isAnonymous } = req.body || {};

  const validCats = ['Academic', 'Infrastructure', 'IT & Network', 'Faculty & Grading', 'Campus Security', 'Other'];
  const validPriorities = ['normal', 'high', 'urgent'];

  if (!validCats.includes(category)) {
    res.status(400).json({ error: 'Select a valid complaint category.' });
    return;
  }
  if (typeof title !== 'string' || title.trim().length < 5 || title.trim().length > 160) {
    res.status(400).json({ error: 'Complaint title must be between 5 and 160 characters.' });
    return;
  }
  if (typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 3000) {
    res.status(400).json({ error: 'Complaint description must be between 10 and 3000 characters.' });
    return;
  }

  const safePriority = validPriorities.includes(priority) ? priority : 'normal';

  const info = db
    .prepare(
      `INSERT INTO complaints (user_id, category, title, description, priority, is_anonymous, status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 'submitted', 0)`
    )
    .run(user.id, category, title.trim(), description.trim(), safePriority, isAnonymous ? 1 : 0);

  const cId = Number(info.lastInsertRowid);

  // Notify staff & admins
  const handlers = db.prepare("SELECT id FROM users WHERE role IN ('staff', 'admin') AND is_active = 1").all() as { id: number }[];
  for (const h of handlers) {
    createNotification(h.id, `New Complaint Registered (${category})`, title.trim(), 'complaints');
  }

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'COMPLAINT_REGISTER',
    targetType: 'complaint',
    targetId: cId,
    details: `Registered ${safePriority} ${category} complaint${isAnonymous ? ' (anonymous)' : ''}.`,
    ipAddress: req.ip,
  });

  res.status(201).json({ id: cId });
});

app.patch(
  '/api/complaints/:id',
  requireAuth,
  requireRole(['staff', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const actor = req.user!;
    const cId = Number(req.params.id);
    const { status, resolutionNote } = req.body || {};

    if (!['submitted', 'under_review', 'resolved', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Invalid complaint status.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM complaints WHERE id = ?').get(cId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    db.prepare(
      `UPDATE complaints
       SET status = ?, resolution_note = ?, handled_by = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(status, typeof resolutionNote === 'string' ? resolutionNote.trim().slice(0, 2000) : '', actor.id, cId);

    createNotification(
      existing.user_id,
      `Complaint Status Updated: ${status.replace('_', ' ')}`,
      `"${existing.title}" was marked ${status.replace('_', ' ')} by ${actor.full_name}.`,
      'complaints'
    );

    logAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'COMPLAINT_UPDATE',
      targetType: 'complaint',
      targetId: cId,
      details: `Updated status to ${status}.`,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

// ---------------- HOMEWORK & NOT-DONE RECORD ----------------

app.get('/api/homework', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const scope = typeof req.query.scope === 'string' ? req.query.scope.trim() : '';
  const teacherOnlyFilter = (user.role === 'teacher' || user.role === 'admin') && scope === 'mine';

  const assignments = (
    teacherOnlyFilter
      ? db
          .prepare(
            `SELECT h.*, u.full_name as teacher_name
             FROM homework_assignments h
             JOIN users u ON u.id = h.teacher_id
             WHERE h.teacher_id = ?
             ORDER BY h.due_date DESC, h.id DESC`
          )
          .all(user.id)
      : db
          .prepare(
            `SELECT h.*, u.full_name as teacher_name
             FROM homework_assignments h
             JOIN users u ON u.id = h.teacher_id
             ORDER BY h.due_date DESC, h.id DESC`
          )
          .all()
  ) as any[];

  if (user.role === 'student') {
    const mySubs = db
      .prepare('SELECT * FROM homework_submissions WHERE student_id = ?')
      .all(user.id) as any[];
    const subMap = new Map(mySubs.map((s) => [s.assignment_id, s]));

    const enriched = assignments.map((a) => {
      const sub = subMap.get(a.id) || null;
      return {
        ...a,
        mySubmission: sub,
      };
    });
    res.json({ assignments: enriched, records: mySubs });
    return;
  }

  // Teacher / Staff / Admin view: include all student records per assignment + student directory for marking not_done
  const submissions = (
    teacherOnlyFilter
      ? db
          .prepare(
            `SELECT s.*, u.full_name as student_name, sp.student_code, sp.faculty, sp.semester,
                    a.title as assignment_title, a.subject, a.due_date, r.full_name as reviewer_name
             FROM homework_submissions s
             JOIN users u ON u.id = s.student_id
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             JOIN homework_assignments a ON a.id = s.assignment_id
             LEFT JOIN users r ON r.id = s.reviewed_by
             WHERE a.teacher_id = ?
             ORDER BY s.id DESC`
          )
          .all(user.id)
      : db
          .prepare(
            `SELECT s.*, u.full_name as student_name, sp.student_code, sp.faculty, sp.semester,
                    a.title as assignment_title, a.subject, a.due_date, r.full_name as reviewer_name
             FROM homework_submissions s
             JOIN users u ON u.id = s.student_id
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             JOIN homework_assignments a ON a.id = s.assignment_id
             LEFT JOIN users r ON r.id = s.reviewed_by
             ORDER BY s.id DESC`
          )
          .all()
  ) as any[];

  const students = db
    .prepare(
      `SELECT u.id, u.full_name, sp.student_code, sp.faculty, sp.semester
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.role = 'student' AND u.is_active = 1
       ORDER BY u.full_name ASC`
    )
    .all();

  res.json({ assignments, submissions, students });
});

app.delete('/api/homework/:id', requireAuth, requireRole(['teacher', 'admin']), mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const hwId = Number(req.params.id);
  const existing = db.prepare('SELECT id, teacher_id, title FROM homework_assignments WHERE id = ?').get(hwId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Homework assignment not found.' });
    return;
  }
  if (user.role !== 'admin' && existing.teacher_id !== user.id) {
    res.status(403).json({ error: 'Only the teacher who created this assignment can delete it.' });
    return;
  }
  db.prepare('DELETE FROM homework_assignments WHERE id = ?').run(hwId);
  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'HOMEWORK_DELETE',
    targetType: 'homework',
    targetId: hwId,
    details: `Deleted assignment "${existing.title}".`,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

app.post(
  '/api/homework',
  requireAuth,
  requireRole(['teacher', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { subject, faculty, semester, title, instructions, dueDate } = req.body || {};
    if (typeof subject !== 'string' || !subject.trim() || typeof title !== 'string' || title.trim().length < 4) {
      res.status(400).json({ error: 'Subject and homework title (min 4 chars) are required.' });
      return;
    }
    if (typeof instructions !== 'string' || instructions.trim().length < 10) {
      res.status(400).json({ error: 'Homework instructions must be at least 10 characters.' });
      return;
    }
    if (typeof dueDate !== 'string' || !dueDate.trim()) {
      res.status(400).json({ error: 'Due date is required.' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO homework_assignments (teacher_id, subject, faculty, semester, title, instructions, due_date, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        user.id,
        subject.trim().slice(0, 80),
        typeof faculty === 'string' && faculty.trim() ? faculty.trim() : 'BSc.CSIT',
        typeof semester === 'string' && semester.trim() ? semester.trim() : '5th Semester',
        title.trim().slice(0, 160),
        instructions.trim().slice(0, 3000),
        dueDate.trim().slice(0, 30)
      );

    const hwId = Number(info.lastInsertRowid);
    syncAssignmentToPg({
      subject: subject.trim().slice(0, 80),
      faculty: typeof faculty === 'string' && faculty.trim() ? faculty.trim() : 'BSc.CSIT',
      semester: typeof semester === 'string' && semester.trim() ? semester.trim() : '5th Semester',
      title: title.trim().slice(0, 160),
      instructions: instructions.trim().slice(0, 3000),
      dueDate: dueDate.trim().slice(0, 30),
      teacherUid: user.email,
      teacherName: user.full_name,
    }).catch((err) => console.error('Cloud SQL assignment sync warning:', err));

    const students = db.prepare("SELECT id FROM users WHERE role = 'student' AND is_active = 1").all() as { id: number }[];
    for (const s of students) {
      createNotification(s.id, `New Homework (${subject.trim()})`, `${title.trim()} — Due ${dueDate.trim()}`, 'homework');
    }

    logAudit({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'HOMEWORK_CREATE',
      targetType: 'homework',
      targetId: hwId,
      details: `Assigned "${title.trim()}" due ${dueDate.trim()}.`,
      ipAddress: req.ip,
    });

    res.status(201).json({ id: hwId });
  }
);

app.post(
  '/api/homework/:id/submit',
  requireAuth,
  requireRole(['student']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const hwId = Number(req.params.id);
    const { submissionText } = req.body || {};

    if (typeof submissionText !== 'string' || submissionText.trim().length < 10) {
      res.status(400).json({ error: 'Homework submission must be at least 10 characters.' });
      return;
    }

    const hw = db
      .prepare(
        `SELECT h.*, u.email as teacher_email, u.full_name as teacher_name
         FROM homework_assignments h JOIN users u ON u.id = h.teacher_id
         WHERE h.id = ?`
      )
      .get(hwId) as any;
    if (!hw) {
      res.status(404).json({ error: 'Homework assignment not found.' });
      return;
    }

    db.prepare(
      `INSERT INTO homework_submissions (assignment_id, student_id, submission_text, status, submitted_at)
       VALUES (?, ?, ?, 'submitted', datetime('now'))
       ON CONFLICT(assignment_id, student_id)
       DO UPDATE SET submission_text = excluded.submission_text, status = 'submitted', submitted_at = datetime('now')`
    ).run(hwId, user.id, submissionText.trim().slice(0, 5000));

    const sp = db.prepare('SELECT student_code FROM student_profiles WHERE user_id = ?').get(user.id) as
      | { student_code: string }
      | undefined;

    syncAssignmentSubmissionToPg({
      assignmentTitle: hw.title,
      subject: hw.subject,
      dueDate: hw.due_date,
      faculty: hw.faculty,
      semester: hw.semester,
      instructions: hw.instructions,
      teacherUid: hw.teacher_email,
      teacherName: hw.teacher_name,
      studentUid: user.email,
      studentName: user.full_name,
      studentCode: sp?.student_code || '',
      submissionText: submissionText.trim().slice(0, 5000),
      status: 'submitted',
    }).catch((err) => console.error('Cloud SQL homework submission sync warning:', err));

    createNotification(hw.teacher_id, 'Homework Submitted', `${user.full_name} submitted "${hw.title}".`, 'homework');

    logAudit({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'HOMEWORK_SUBMIT',
      targetType: 'homework',
      targetId: hwId,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

app.patch(
  '/api/homework/:id/record',
  requireAuth,
  requireRole(['teacher', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const actor = req.user!;
    const hwId = Number(req.params.id);
    const { studentId, status, grade, teacherRemark } = req.body || {};

    if (!Number.isInteger(Number(studentId)) || !['completed', 'not_done', 'submitted'].includes(status)) {
      res.status(400).json({ error: 'Valid studentId and status (completed, not_done, submitted) are required.' });
      return;
    }

    const hw = db
      .prepare(
        `SELECT h.*, u.email as teacher_email, u.full_name as teacher_name
         FROM homework_assignments h JOIN users u ON u.id = h.teacher_id
         WHERE h.id = ?`
      )
      .get(hwId) as any;
    if (!hw) {
      res.status(404).json({ error: 'Homework assignment not found.' });
      return;
    }

    const gradeVal = typeof grade === 'string' ? grade.trim().slice(0, 30) : status === 'not_done' ? '0/20' : '';
    const remarkVal = typeof teacherRemark === 'string' ? teacherRemark.trim().slice(0, 500) : '';

    db.prepare(
      `INSERT INTO homework_submissions (assignment_id, student_id, submission_text, status, grade, teacher_remark, reviewed_by, reviewed_at)
       VALUES (?, ?, '', ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(assignment_id, student_id)
       DO UPDATE SET status = excluded.status, grade = excluded.grade, teacher_remark = excluded.teacher_remark,
                     reviewed_by = excluded.reviewed_by, reviewed_at = datetime('now')`
    ).run(hwId, Number(studentId), status, gradeVal, remarkVal, actor.id);

    const stInfo = db
      .prepare(
        `SELECT u.email, u.full_name, sp.student_code
         FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id = ?`
      )
      .get(Number(studentId)) as { email: string; full_name: string; student_code?: string } | undefined;

    if (stInfo) {
      syncAssignmentSubmissionToPg({
        assignmentTitle: hw.title,
        subject: hw.subject,
        dueDate: hw.due_date,
        faculty: hw.faculty,
        semester: hw.semester,
        instructions: hw.instructions,
        teacherUid: hw.teacher_email,
        teacherName: hw.teacher_name,
        studentUid: stInfo.email,
        studentName: stInfo.full_name,
        studentCode: stInfo.student_code || '',
        submissionText: '',
        status,
        grade: gradeVal,
        teacherRemark: remarkVal,
      }).catch((err) => console.error('Cloud SQL homework record sync warning:', err));
    }

    createNotification(
      Number(studentId),
      status === 'not_done' ? 'Missing Homework Recorded' : 'Homework Reviewed',
      `"${hw.title}" was marked as ${status === 'not_done' ? 'Not Done' : status} by ${actor.full_name}.`,
      'homework'
    );

    logAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: `HOMEWORK_RECORD_${status.toUpperCase()}`,
      targetType: 'homework',
      targetId: hwId,
      details: `Marked student #${studentId} as ${status}.`,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

// ---------------- SUBJECT & CLASS ATTENDANCE ----------------

app.get('/api/attendance', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';

  const conditions: string[] = [];
  const params: any[] = [];
  if (user.role === 'student') {
    conditions.push('ca.student_id = ?');
    params.push(user.id);
  }
  if (subject && subject !== 'All') {
    conditions.push('ca.subject = ?');
    params.push(subject);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const records = db
    .prepare(
      `SELECT ca.*, u.full_name as student_name, sp.student_code, sp.faculty, sp.semester,
              m.full_name as marked_by_name
       FROM class_attendance ca
       JOIN users u ON u.id = ca.student_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN users m ON m.id = ca.marked_by
       ${where}
       ORDER BY ca.attendance_date DESC, ca.id DESC LIMIT 150`
    )
    .all(...params);

  const students =
    user.role === 'student'
      ? []
      : db
          .prepare(
            `SELECT u.id, u.full_name, sp.student_code, sp.faculty, sp.semester
             FROM users u
             JOIN student_profiles sp ON sp.user_id = u.id
             WHERE u.role = 'student' AND u.is_active = 1
             ORDER BY u.full_name ASC`
          )
          .all();

  res.json({ records, students });
});

app.post(
  '/api/attendance',
  requireAuth,
  requireRole(['teacher', 'staff', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const actor = req.user!;
    const { studentId, subject, attendanceDate, status, note } = req.body || {};

    if (!Number.isInteger(Number(studentId)) || typeof subject !== 'string' || !subject.trim()) {
      res.status(400).json({ error: 'Student and subject are required.' });
      return;
    }
    if (typeof attendanceDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate.trim())) {
      res.status(400).json({ error: 'Valid YYYY-MM-DD attendance date is required.' });
      return;
    }
    if (!['present', 'absent', 'late'].includes(status)) {
      res.status(400).json({ error: 'Status must be present, absent, or late.' });
      return;
    }

    const st = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, sp.student_code
         FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id = ? AND u.role = 'student'`
      )
      .get(Number(studentId)) as { id: number; email: string; full_name: string; student_code?: string } | undefined;

    if (!st) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 300) : '';
    db.prepare(
      `INSERT INTO class_attendance (student_id, subject, attendance_date, status, note, marked_by, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 0)
       ON CONFLICT(student_id, subject, attendance_date)
       DO UPDATE SET status = excluded.status, note = excluded.note, marked_by = excluded.marked_by`
    ).run(st.id, subject.trim().slice(0, 80), attendanceDate.trim(), status, cleanNote, actor.id);

    syncAttendanceRecordToPg({
      userUid: st.email,
      studentName: st.full_name,
      studentCode: st.student_code || '',
      subjectOrGate: subject.trim().slice(0, 80),
      eventType: status,
      status: 'verified',
      note: `${attendanceDate.trim()}${cleanNote ? ` — ${cleanNote}` : ''}`,
      recordedBy: actor.full_name,
    }).catch((err) => console.error('Cloud SQL class attendance sync warning:', err));

    createNotification(
      st.id,
      `Class Attendance Recorded (${status.toUpperCase()})`,
      `${subject.trim()} on ${attendanceDate.trim()} marked "${status}" by ${actor.full_name}.`,
      'attendance'
    );

    logAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: `ATTENDANCE_${status.toUpperCase()}`,
      targetType: 'attendance',
      targetId: st.id,
      details: `${subject.trim()} on ${attendanceDate.trim()} (${status}).`,
      ipAddress: req.ip,
    });

    res.status(201).json({ ok: true });
  }
);

// ---------------- PROGRAMMING LEARNING LAB ----------------

app.get('/api/programming/lessons', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const lessons = db.prepare('SELECT * FROM programming_lessons ORDER BY order_index ASC, id ASC').all() as any[];
  const progress = db
    .prepare('SELECT lesson_id, status, last_code, updated_at FROM programming_progress WHERE user_id = ?')
    .all(user.id) as any[];
  const progMap = new Map(progress.map((p) => [p.lesson_id, p]));

  res.json({
    lessons: lessons.map((l) => ({
      ...l,
      progress: progMap.get(l.id) || null,
    })),
  });
});

app.post('/api/programming/progress', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { lessonId, status, code } = req.body || {};
  if (!Number.isInteger(Number(lessonId)) || !['in_progress', 'completed'].includes(status)) {
    res.status(400).json({ error: 'Valid lessonId and status required.' });
    return;
  }

  db.prepare(
    `INSERT INTO programming_progress (user_id, lesson_id, status, last_code, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, lesson_id)
     DO UPDATE SET status = excluded.status, last_code = excluded.last_code, updated_at = datetime('now')`
  ).run(user.id, Number(lessonId), status, typeof code === 'string' ? code.slice(0, 8000) : '');

  res.json({ ok: true });
});

app.post(
  '/api/programming/lessons',
  requireAuth,
  requireRole(['teacher', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { track, title, difficulty, description, starterCode, solutionHint, expectedOutput } = req.body || {};
    if (!['JavaScript', 'Python', 'C & DSA', 'SQL'].includes(track)) {
      res.status(400).json({ error: 'Invalid programming track.' });
      return;
    }
    if (typeof title !== 'string' || title.trim().length < 4 || typeof starterCode !== 'string') {
      res.status(400).json({ error: 'Title and starter code are required.' });
      return;
    }

    const nextIdx =
      ((db.prepare('SELECT MAX(order_index) as m FROM programming_lessons').get() as { m: number | null }).m || 0) + 1;

    const info = db
      .prepare(
        `INSERT INTO programming_lessons (track, title, difficulty, description, starter_code, solution_hint, expected_output, order_index, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        track,
        title.trim().slice(0, 120),
        ['Beginner', 'Intermediate', 'Advanced'].includes(difficulty) ? difficulty : 'Beginner',
        typeof description === 'string' ? description.trim().slice(0, 1500) : '',
        starterCode.slice(0, 5000),
        typeof solutionHint === 'string' ? solutionHint.trim().slice(0, 1000) : '',
        typeof expectedOutput === 'string' ? expectedOutput.trim().slice(0, 1000) : '',
        nextIdx,
        user.id
      );

    res.status(201).json({ id: Number(info.lastInsertRowid) });
  }
);

app.post('/api/ai/code-mentor', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
  const { lessonId, code } = req.body || {};
  const lesson = db.prepare('SELECT * FROM programming_lessons WHERE id = ?').get(Number(lessonId)) as any;
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }
  try {
    const result = await generateCodeMentorHint({
      track: lesson.track,
      lessonTitle: lesson.title,
      code: typeof code === 'string' ? code : lesson.starter_code,
      solutionHint: lesson.solution_hint,
    });
    res.json(result);
  } catch (err: any) {
    console.error('Gemini code mentor error:', err);
    res.status(502).json({ error: err?.message || 'Code mentor request failed.' });
  }
});

// ---------------- STUDENT LEAVE & ABSENCE APPLICATIONS ----------------

const LEAVE_REASON_CATEGORIES = [
  'Medical / Illness',
  'Family Emergency',
  'College / Official Event',
  'Travel / Transport',
  'Personal / Other',
] as const;

app.get(
  '/api/applications',
  requireAuth,
  requireRole(['student', 'teacher', 'admin']),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const scope = typeof req.query.scope === 'string' ? req.query.scope.trim() : '';

    const conditions: string[] = [];
    const params: any[] = [];

    if (user.role === 'student') {
      conditions.push('la.student_id = ?');
      params.push(user.id);
    } else if (user.role === 'teacher' && scope === 'mine') {
      conditions.push('(la.teacher_id = ? OR la.teacher_id IS NULL)');
      params.push(user.id);
    }

    if (status && ['pending', 'accepted', 'rejected'].includes(status)) {
      conditions.push('la.status = ?');
      params.push(status);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const applications = db
      .prepare(
        `SELECT la.*,
                s.full_name as student_name, sp.student_code, sp.faculty, sp.semester,
                t.full_name as teacher_name, tp.employee_code as teacher_code,
                r.full_name as reviewer_name
         FROM leave_applications la
         JOIN users s ON s.id = la.student_id
         LEFT JOIN student_profiles sp ON sp.user_id = s.id
         LEFT JOIN users t ON t.id = la.teacher_id
         LEFT JOIN teacher_profiles tp ON tp.user_id = t.id
         LEFT JOIN users r ON r.id = la.reviewed_by
         ${where}
         ORDER BY CASE la.status WHEN 'pending' THEN 0 ELSE 1 END, la.created_at DESC, la.id DESC
         LIMIT 150`
      )
      .all(...params);

    const teachers = db
      .prepare(
        `SELECT u.id, u.full_name, tp.employee_code, tp.department
         FROM users u
         LEFT JOIN teacher_profiles tp ON tp.user_id = u.id
         WHERE u.role = 'teacher' AND u.is_active = 1
         ORDER BY u.full_name ASC`
      )
      .all();

    res.json({ applications, teachers });
  }
);

app.post(
  '/api/applications',
  requireAuth,
  requireRole(['student', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const actor = req.user!;
    const { teacherId, subject, absenceDate, endDate, reasonCategory, title, description } = req.body || {};

    if (typeof absenceDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(absenceDate.trim())) {
      res.status(400).json({ error: 'Valid absence date (YYYY-MM-DD) is required.' });
      return;
    }

    const cleanAbsenceDate = absenceDate.trim();
    const cleanEndDate =
      typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endDate.trim()) ? endDate.trim() : cleanAbsenceDate;

    if (cleanEndDate < cleanAbsenceDate) {
      res.status(400).json({ error: 'End date cannot be earlier than the absence start date.' });
      return;
    }

    if (!LEAVE_REASON_CATEGORIES.includes(reasonCategory)) {
      res.status(400).json({ error: 'Please select a valid absence reason category.' });
      return;
    }

    if (typeof title !== 'string' || title.trim().length < 4 || title.trim().length > 140) {
      res.status(400).json({ error: 'Application headline must be between 4 and 140 characters.' });
      return;
    }

    if (typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 2500) {
      res.status(400).json({ error: 'Please describe your problem clearly (10 to 2500 characters).' });
      return;
    }

    let resolvedTeacherId: number | null = null;
    if (teacherId !== undefined && teacherId !== null && teacherId !== '' && Number(teacherId) > 0) {
      const targetTeacher = db
        .prepare("SELECT id FROM users WHERE id = ? AND role = 'teacher' AND is_active = 1")
        .get(Number(teacherId)) as { id: number } | undefined;
      if (!targetTeacher) {
        res.status(400).json({ error: 'Selected teacher account was not found or is inactive.' });
        return;
      }
      resolvedTeacherId = targetTeacher.id;
    }

    const cleanSubject = typeof subject === 'string' ? subject.trim().slice(0, 80) : '';
    const info = db
      .prepare(
        `INSERT INTO leave_applications (
           student_id, teacher_id, subject, absence_date, end_date,
           reason_category, title, description, status, is_demo
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0)`
      )
      .run(
        actor.id,
        resolvedTeacherId,
        cleanSubject,
        cleanAbsenceDate,
        cleanEndDate,
        reasonCategory,
        title.trim(),
        description.trim()
      );

    const appId = Number(info.lastInsertRowid);

    if (resolvedTeacherId) {
      createNotification(
        resolvedTeacherId,
        `New Leave Application (${reasonCategory})`,
        `${actor.full_name} submitted an absence request for ${cleanAbsenceDate}: "${title.trim()}"`,
        'applications'
      );
    } else {
      const teachers = db.prepare("SELECT id FROM users WHERE role = 'teacher' AND is_active = 1").all() as {
        id: number;
      }[];
      for (const t of teachers) {
        createNotification(
          t.id,
          `New Leave Application (${reasonCategory})`,
          `${actor.full_name} submitted an absence request for ${cleanAbsenceDate}: "${title.trim()}"`,
          'applications'
        );
      }
    }

    logAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LEAVE_APPLICATION_CREATE',
      targetType: 'leave_application',
      targetId: appId,
      details: `Submitted absence application for ${cleanAbsenceDate} (${reasonCategory}).`,
      ipAddress: req.ip,
    });

    res.status(201).json({ id: appId });
  }
);

app.patch(
  '/api/applications/:id/review',
  requireAuth,
  requireRole(['teacher', 'admin']),
  mutationLimiter,
  (req: AuthenticatedRequest, res) => {
    const actor = req.user!;
    const appId = Number(req.params.id);
    const { status, reviewerRemark, recordExcusedAbsence } = req.body || {};

    if (!Number.isInteger(appId) || appId <= 0) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    if (!['accepted', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Decision status must be accepted or rejected.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM leave_applications WHERE id = ?').get(appId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Leave application not found.' });
      return;
    }

    const cleanRemark = typeof reviewerRemark === 'string' ? reviewerRemark.trim().slice(0, 1000) : '';

    db.prepare(
      `UPDATE leave_applications
       SET status = ?, reviewer_remark = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(status, cleanRemark, actor.id, appId);

    // Optionally annotate or record excused absence in class_attendance ledger when accepted
    if (status === 'accepted' && existing.subject) {
      const existingAtt = db
        .prepare('SELECT id, note FROM class_attendance WHERE student_id = ? AND subject = ? AND attendance_date = ?')
        .get(existing.student_id, existing.subject, existing.absence_date) as
        | { id: number; note: string }
        | undefined;

      const leaveTag = `Leave accepted by ${actor.full_name} (${existing.reason_category})`;
      if (existingAtt) {
        const nextNote = existingAtt.note?.includes('Leave accepted by')
          ? existingAtt.note
          : existingAtt.note
            ? `${existingAtt.note} · ${leaveTag}`
            : leaveTag;
        db.prepare('UPDATE class_attendance SET note = ? WHERE id = ?').run(nextNote.slice(0, 300), existingAtt.id);
      } else if (recordExcusedAbsence === true) {
        db.prepare(
          `INSERT INTO class_attendance (student_id, subject, attendance_date, status, note, marked_by, is_demo)
           VALUES (?, ?, ?, 'absent', ?, ?, 0)`
        ).run(existing.student_id, existing.subject, existing.absence_date, leaveTag.slice(0, 300), actor.id);
      }
    }

    createNotification(
      existing.student_id,
      status === 'accepted' ? 'Leave Application Accepted' : 'Leave Application Declined',
      `Your absence request "${existing.title}" (${existing.absence_date}) was ${status} by ${actor.full_name}.${
        cleanRemark ? ` Remark: ${cleanRemark}` : ''
      }`,
      'applications'
    );

    logAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: `LEAVE_APPLICATION_${status.toUpperCase()}`,
      targetType: 'leave_application',
      targetId: appId,
      details: `${status === 'accepted' ? 'Accepted' : 'Declined'} student #${existing.student_id} leave application for ${existing.absence_date}.`,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

app.delete('/api/applications/:id', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const appId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM leave_applications WHERE id = ?').get(appId) as any;

  if (!existing) {
    res.status(404).json({ error: 'Leave application not found.' });
    return;
  }

  if (actor.role !== 'admin') {
    if (existing.student_id !== actor.id) {
      res.status(403).json({ error: 'You can only withdraw your own leave application.' });
      return;
    }
    if (existing.status !== 'pending') {
      res.status(400).json({ error: 'Only pending applications can be withdrawn.' });
      return;
    }
  }

  db.prepare('DELETE FROM leave_applications WHERE id = ?').run(appId);

  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'LEAVE_APPLICATION_DELETE',
    targetType: 'leave_application',
    targetId: appId,
    details: `Removed leave application "${existing.title}".`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

// ---------------- ADMINISTRATION CONTACT & CAMPUS COMMUNICATION DESK ----------------

const ADMIN_CONTACT_CATEGORIES = [
  'General Inquiry',
  'Academic & Exam',
  'Fee & Scholarship',
  'ID & Verification',
  'Disciplinary / Conduct',
  'Attendance Follow-up',
  'Emergency / Urgent',
] as const;

function getAdminContactDirectory() {
  return {
    email: getSecuritySetting('admin_contact_email', 'administration@megacollege.edu.np'),
    phone: getSecuritySetting('admin_contact_phone', '+977-01-4490123'),
    emergencyPhone: getSecuritySetting('admin_emergency_phone', '+977-9801002026'),
    officeHours: getSecuritySetting('admin_office_hours', 'Sun - Fri, 06:30 AM - 04:00 PM'),
    location: getSecuritySetting(
      'admin_office_location',
      'Block A, Ground Floor — Central Administration Office, Mega College, Nepal'
    ),
  };
}

app.get('/api/public/admin-contact', (_req, res) => {
  res.json({ directory: getAdminContactDirectory() });
});

app.post('/api/public/contact-admin', authLimiter, (req, res) => {
  const { name, email, phone, category, subject, message } = req.body || {};

  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    res.status(400).json({ error: 'Please enter your full name (2 to 80 characters).' });
    return;
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Please enter a valid email address so administration can reply.' });
    return;
  }
  if (typeof subject !== 'string' || subject.trim().length < 4 || subject.trim().length > 150) {
    res.status(400).json({ error: 'Subject must be between 4 and 150 characters.' });
    return;
  }
  if (typeof message !== 'string' || message.trim().length < 10 || message.trim().length > 2500) {
    res.status(400).json({ error: 'Message must be between 10 and 2500 characters.' });
    return;
  }

  const safeCategory = ADMIN_CONTACT_CATEGORIES.includes(category) ? category : 'General Inquiry';
  const cleanPhone = typeof phone === 'string' ? phone.trim().slice(0, 30) : '';

  const threadId = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO admin_contact_threads (
           created_by, initiated_by_role, target_type, target_user_id, target_role, target_faculty,
           visitor_name, visitor_email, visitor_phone, category, priority, subject, status, is_demo
         )
         VALUES (NULL, 'visitor', 'admin_office', NULL, 'admin', '', ?, ?, ?, ?, 'normal', ?, 'open', 0)`
      )
      .run(name.trim(), email.trim().toLowerCase(), cleanPhone, safeCategory, subject.trim());

    const tid = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO admin_contact_messages (thread_id, sender_id, sender_name, sender_role, body)
       VALUES (?, NULL, ?, 'visitor', ?)`
    ).run(tid, name.trim(), message.trim());
    return tid;
  })();

  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all() as { id: number }[];
  for (const a of admins) {
    createNotification(
      a.id,
      `New Administration Inquiry (${safeCategory})`,
      `${name.trim()} (${email.trim().toLowerCase()}) sent: "${subject.trim()}"`,
      'contact'
    );
  }

  logAudit({
    actorEmail: email.trim().toLowerCase(),
    actorRole: 'visitor',
    action: 'ADMIN_CONTACT_PUBLIC_INQUIRY',
    targetType: 'admin_contact_thread',
    targetId: threadId,
    details: `Public inquiry "${subject.trim()}" (${safeCategory}).`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    id: threadId,
    message: 'Your inquiry has been delivered to Mega College Central Administration.',
  });
});

app.get('/api/admin-contact/threads', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  let studentFaculty = '';
  if (user.role === 'student') {
    const sp = db.prepare('SELECT faculty FROM student_profiles WHERE user_id = ?').get(user.id) as
      | { faculty: string }
      | undefined;
    studentFaculty = sp?.faculty || '';
  }

  const conditions: string[] = [];
  const params: any[] = [];

  if (user.role !== 'admin') {
    conditions.push(
      `(t.target_user_id = ? OR t.created_by = ? OR (t.target_type = 'role_group' AND (t.target_role = ? OR t.target_role = 'all') AND (t.target_faculty = '' OR t.target_faculty = ?)))`
    );
    params.push(user.id, user.id, user.role, studentFaculty);
  }

  if (status && ['open', 'replied', 'resolved'].includes(status)) {
    conditions.push('t.status = ?');
    params.push(status);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT t.*,
              tu.full_name as target_user_name,
              tu.email as target_user_email,
              tu.role as target_user_role,
              COALESCE(tsp.student_code, ttp.employee_code, tst.staff_code, '') as target_user_code,
              cu.full_name as creator_name,
              cu.email as creator_email,
              COALESCE(csp.student_code, ctp.employee_code, cst.staff_code, '') as creator_code
       FROM admin_contact_threads t
       LEFT JOIN users tu ON tu.id = t.target_user_id
       LEFT JOIN student_profiles tsp ON tsp.user_id = tu.id
       LEFT JOIN teacher_profiles ttp ON ttp.user_id = tu.id
       LEFT JOIN staff_profiles tst ON tst.user_id = tu.id
       LEFT JOIN users cu ON cu.id = t.created_by
       LEFT JOIN student_profiles csp ON csp.user_id = cu.id
       LEFT JOIN teacher_profiles ctp ON ctp.user_id = cu.id
       LEFT JOIN staff_profiles cst ON cst.user_id = cu.id
       ${where}
       ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'replied' THEN 1 ELSE 2 END, t.updated_at DESC, t.id DESC
       LIMIT 150`
    )
    .all(...params) as any[];

  const msgStmt = db.prepare(
    `SELECT id, thread_id, sender_id, sender_name, sender_role, body, created_at
     FROM admin_contact_messages
     WHERE thread_id = ?
     ORDER BY id ASC`
  );

  const threads = rows.map((row) => ({
    ...row,
    messages: msgStmt.all(row.id),
  }));

  const contacts =
    user.role === 'admin'
      ? db
          .prepare(
            `SELECT u.id, u.full_name, u.email, u.role,
                    COALESCE(sp.student_code, tp.employee_code, st.staff_code, 'ADMIN') as institutional_code,
                    sp.faculty, sp.semester,
                    COALESCE(tp.department, st.department, '') as department
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             LEFT JOIN teacher_profiles tp ON tp.user_id = u.id
             LEFT JOIN staff_profiles st ON st.user_id = u.id
             WHERE u.is_active = 1 AND u.id != ?
             ORDER BY u.role ASC, u.full_name ASC`
          )
          .all(user.id)
      : [];

  res.json({
    threads,
    contacts,
    directory: getAdminContactDirectory(),
  });
});

app.post('/api/admin-contact/threads', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const { targetType, targetUserId, targetRole, targetFaculty, category, priority, subject, message } = req.body || {};

  if (typeof subject !== 'string' || subject.trim().length < 4 || subject.trim().length > 150) {
    res.status(400).json({ error: 'Subject must be between 4 and 150 characters.' });
    return;
  }
  if (typeof message !== 'string' || message.trim().length < 5 || message.trim().length > 3000) {
    res.status(400).json({ error: 'Message body must be between 5 and 3000 characters.' });
    return;
  }

  const safeCategory = ADMIN_CONTACT_CATEGORIES.includes(category) ? category : 'General Inquiry';
  const safePriority = ['normal', 'important', 'urgent'].includes(priority) ? priority : 'normal';

  if (actor.role === 'admin') {
    const mode = targetType === 'role_group' ? 'role_group' : 'user';

    if (mode === 'user') {
      const recipientId = Number(targetUserId);
      if (!Number.isInteger(recipientId) || recipientId <= 0) {
        res.status(400).json({ error: 'Please select a student, teacher, or staff member to contact.' });
        return;
      }
      const recipient = db.prepare('SELECT id, full_name, email, role, is_active FROM users WHERE id = ?').get(recipientId) as
        | { id: number; full_name: string; email: string; role: UserRole; is_active: number }
        | undefined;
      if (!recipient || !recipient.is_active) {
        res.status(404).json({ error: 'Selected campus member was not found or is inactive.' });
        return;
      }

      const threadId = db.transaction(() => {
        const info = db
          .prepare(
            `INSERT INTO admin_contact_threads (
               created_by, initiated_by_role, target_type, target_user_id, target_role, target_faculty,
               category, priority, subject, status, is_demo
             )
             VALUES (?, 'admin', 'user', ?, ?, '', ?, ?, ?, 'open', 0)`
          )
          .run(actor.id, recipient.id, recipient.role, safeCategory, safePriority, subject.trim());
        const tid = Number(info.lastInsertRowid);
        db.prepare(
          `INSERT INTO admin_contact_messages (thread_id, sender_id, sender_name, sender_role, body)
           VALUES (?, ?, ?, 'admin', ?)`
        ).run(tid, actor.id, actor.full_name, message.trim());
        return tid;
      })();

      createNotification(
        recipient.id,
        `Message from Administration (${safeCategory})`,
        `${actor.full_name}: "${subject.trim()}"`,
        'contact'
      );

      logAudit({
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'ADMIN_CONTACT_DIRECT_SEND',
        targetType: 'admin_contact_thread',
        targetId: threadId,
        details: `Administration contacted ${recipient.full_name} (${recipient.role}) regarding "${subject.trim()}".`,
        ipAddress: req.ip,
      });

      res.status(201).json({ id: threadId });
      return;
    }

    // Group broadcast by admin
    const safeTargetRole = ['all', 'student', 'teacher', 'staff'].includes(targetRole) ? targetRole : 'student';
    const cleanFaculty = typeof targetFaculty === 'string' ? targetFaculty.trim().slice(0, 50) : '';

    const threadId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO admin_contact_threads (
             created_by, initiated_by_role, target_type, target_user_id, target_role, target_faculty,
             category, priority, subject, status, is_demo
           )
           VALUES (?, 'admin', 'role_group', NULL, ?, ?, ?, ?, ?, 'open', 0)`
        )
        .run(actor.id, safeTargetRole, cleanFaculty, safeCategory, safePriority, subject.trim());
      const tid = Number(info.lastInsertRowid);
      db.prepare(
        `INSERT INTO admin_contact_messages (thread_id, sender_id, sender_name, sender_role, body)
         VALUES (?, ?, ?, 'admin', ?)`
      ).run(tid, actor.id, actor.full_name, message.trim());
      return tid;
    })();

    const recipientRows =
      safeTargetRole === 'all'
        ? (db.prepare("SELECT id FROM users WHERE role != 'admin' AND is_active = 1").all() as { id: number }[])
        : safeTargetRole === 'student' && cleanFaculty
          ? (db
              .prepare(
                `SELECT u.id FROM users u
                 JOIN student_profiles sp ON sp.user_id = u.id
                 WHERE u.role = 'student' AND u.is_active = 1 AND sp.faculty = ?`
              )
              .all(cleanFaculty) as { id: number }[])
          : (db.prepare('SELECT id FROM users WHERE role = ? AND is_active = 1').all(safeTargetRole) as { id: number }[]);

    for (const r of recipientRows) {
      createNotification(
        r.id,
        `Administration Dispatch (${safeCategory})`,
        `${subject.trim()}`,
        'contact'
      );
    }

    logAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ADMIN_CONTACT_GROUP_DISPATCH',
      targetType: 'admin_contact_thread',
      targetId: threadId,
      details: `Administration dispatched "${subject.trim()}" to ${safeTargetRole}${cleanFaculty ? ` (${cleanFaculty})` : ''} (${recipientRows.length} recipients).`,
      ipAddress: req.ip,
    });

    res.status(201).json({ id: threadId, recipientCount: recipientRows.length });
    return;
  }

  // Non-admin member contacting Administration
  const threadId = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO admin_contact_threads (
           created_by, initiated_by_role, target_type, target_user_id, target_role, target_faculty,
           category, priority, subject, status, is_demo
         )
         VALUES (?, ?, 'admin_office', ?, 'admin', '', ?, ?, ?, 'open', 0)`
      )
      .run(actor.id, actor.role, actor.id, safeCategory, safePriority, subject.trim());
    const tid = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO admin_contact_messages (thread_id, sender_id, sender_name, sender_role, body)
       VALUES (?, ?, ?, ?, ?)`
    ).run(tid, actor.id, actor.full_name, actor.role, message.trim());
    return tid;
  })();

  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all() as { id: number }[];
  for (const a of admins) {
    createNotification(
      a.id,
      `Contact Request from ${actor.full_name} (${actor.role})`,
      `"${subject.trim()}" — ${safeCategory}`,
      'contact'
    );
  }

  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ADMIN_CONTACT_REQUEST',
    targetType: 'admin_contact_thread',
    targetId: threadId,
    details: `Contacted Administration regarding "${subject.trim()}" (${safeCategory}).`,
    ipAddress: req.ip,
  });

  res.status(201).json({ id: threadId });
});

app.post('/api/admin-contact/threads/:id/reply', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const threadId = Number(req.params.id);
  const { body } = req.body || {};

  if (!Number.isInteger(threadId) || threadId <= 0) {
    res.status(400).json({ error: 'Invalid thread ID.' });
    return;
  }
  if (typeof body !== 'string' || body.trim().length < 2 || body.trim().length > 3000) {
    res.status(400).json({ error: 'Reply message must be between 2 and 3000 characters.' });
    return;
  }

  const thread = db.prepare('SELECT * FROM admin_contact_threads WHERE id = ?').get(threadId) as any;
  if (!thread) {
    res.status(404).json({ error: 'Contact thread not found.' });
    return;
  }

  const isParticipant = thread.target_user_id === actor.id || thread.created_by === actor.id;
  if (actor.role !== 'admin') {
    if (thread.target_type === 'role_group') {
      res.status(403).json({ error: 'Start a direct message to Administration to reply privately to a group dispatch.' });
      return;
    }
    if (!isParticipant) {
      res.status(403).json({ error: 'You do not have permission to reply in this thread.' });
      return;
    }
  }

  const nextStatus = actor.role === 'admin' ? 'replied' : thread.status === 'resolved' ? 'open' : 'replied';

  db.transaction(() => {
    db.prepare(
      `INSERT INTO admin_contact_messages (thread_id, sender_id, sender_name, sender_role, body)
       VALUES (?, ?, ?, ?, ?)`
    ).run(threadId, actor.id, actor.full_name, actor.role, body.trim());

    db.prepare("UPDATE admin_contact_threads SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
      nextStatus,
      threadId
    );
  })();

  if (actor.role === 'admin') {
    const notifyTarget = thread.target_user_id || thread.created_by;
    if (notifyTarget) {
      createNotification(
        notifyTarget,
        'Administration Replied',
        `${actor.full_name} replied to "${thread.subject}".`,
        'contact'
      );
    }
  } else {
    const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all() as { id: number }[];
    for (const a of admins) {
      createNotification(
        a.id,
        `Reply from ${actor.full_name}`,
        `New reply in "${thread.subject}".`,
        'contact'
      );
    }
  }

  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ADMIN_CONTACT_REPLY',
    targetType: 'admin_contact_thread',
    targetId: threadId,
    details: `Posted reply in "${thread.subject}".`,
    ipAddress: req.ip,
  });

  res.status(201).json({ ok: true });
});

app.patch('/api/admin-contact/threads/:id/status', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
  const actor = req.user!;
  const threadId = Number(req.params.id);
  const { status } = req.body || {};

  if (!['open', 'replied', 'resolved'].includes(status)) {
    res.status(400).json({ error: 'Invalid thread status.' });
    return;
  }

  const thread = db.prepare('SELECT * FROM admin_contact_threads WHERE id = ?').get(threadId) as any;
  if (!thread) {
    res.status(404).json({ error: 'Contact thread not found.' });
    return;
  }

  const isParticipant = thread.target_user_id === actor.id || thread.created_by === actor.id;
  if (actor.role !== 'admin') {
    if (!isParticipant || status !== 'resolved') {
      res.status(403).json({ error: 'Only administrators can change thread statuses arbitrarily.' });
      return;
    }
  }

  db.prepare("UPDATE admin_contact_threads SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
    status,
    threadId
  );

  logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ADMIN_CONTACT_STATUS',
    targetType: 'admin_contact_thread',
    targetId: threadId,
    details: `Updated contact thread status to ${status}.`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

// ---------------- VITE DEV / STATIC PROD ----------------

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MEGA ONE Smart Campus server running on http://localhost:${PORT}`);
  });
}

startServer();
