import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const DB_PATH = path.join(DATA_DIR, 'mega_one.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

interface Migration {
  id: string;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    id: '001',
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS migrations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'staff', 'admin')),
        is_active INTEGER NOT NULL DEFAULT 1,
        is_demo INTEGER NOT NULL DEFAULT 0,
        avatar_initials TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS student_profiles (
        user_id INTEGER PRIMARY KEY,
        student_code TEXT NOT NULL UNIQUE,
        faculty TEXT NOT NULL,
        semester TEXT NOT NULL,
        batch_year TEXT NOT NULL,
        phone TEXT DEFAULT '',
        bio TEXT DEFAULT '',
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS teacher_profiles (
        user_id INTEGER PRIMARY KEY,
        employee_code TEXT NOT NULL UNIQUE,
        department TEXT NOT NULL,
        subjects_json TEXT NOT NULL DEFAULT '[]',
        qualification TEXT DEFAULT '',
        office_hours TEXT DEFAULT '',
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS staff_profiles (
        user_id INTEGER PRIMARY KEY,
        staff_code TEXT NOT NULL UNIQUE,
        department TEXT NOT NULL,
        shift_window TEXT DEFAULT '06:30 AM - 02:30 PM',
        gate_assignment TEXT DEFAULT 'Main Gate A',
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        subject TEXT NOT NULL,
        ai_category TEXT DEFAULT '',
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        images_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'answered', 'archived')),
        ai_draft_answer TEXT DEFAULT '',
        ai_model_used TEXT DEFAULT '',
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS answers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        question_id INTEGER NOT NULL,
        teacher_id INTEGER NOT NULL,
        body TEXT NOT NULL,
        is_ai_verified INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
        FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS notices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('Exam', 'Routine', 'Holiday', 'Event', 'Workshop', 'Program', 'Operational')),
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
        target_role TEXT NOT NULL DEFAULT 'all' CHECK (target_role IN ('all', 'student', 'teacher', 'staff')),
        content TEXT NOT NULL,
        published_by INTEGER NOT NULL,
        event_date TEXT DEFAULT '',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS learning_resources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        subject TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('Notes', 'Slides', 'Lab Manual', 'Past Paper', 'Reference')),
        faculty TEXT NOT NULL DEFAULT 'BSc.CSIT',
        semester TEXT NOT NULL DEFAULT 'All Semesters',
        description TEXT NOT NULL,
        content_url_or_summary TEXT NOT NULL,
        file_name TEXT DEFAULT '',
        uploaded_by INTEGER NOT NULL,
        views_count INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS qr_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        gate_name TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK (event_type IN ('entry', 'exit')),
        created_by INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS qr_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        qr_token_id INTEGER,
        gate_name TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK (event_type IN ('entry', 'exit')),
        status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'verified', 'corrected', 'rejected')),
        scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
        verified_by INTEGER,
        verified_at TEXT,
        correction_note TEXT DEFAULT '',
        is_demo INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (qr_token_id) REFERENCES qr_tokens(id) ON DELETE SET NULL,
        FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        link_tab TEXT DEFAULT '',
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_id INTEGER,
        actor_email TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT DEFAULT '',
        details TEXT DEFAULT '',
        ip_address TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_by INTEGER,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        reset_code TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_questions_student ON questions(student_id);
      CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject);
      CREATE INDEX IF NOT EXISTS idx_answers_question ON answers(question_id);
      CREATE INDEX IF NOT EXISTS idx_qr_records_user ON qr_records(user_id);
      CREATE INDEX IF NOT EXISTS idx_qr_records_status ON qr_records(status);
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    `,
  },
  {
    id: '002',
    name: 'complaints_programming_homework',
    sql: `
      CREATE TABLE IF NOT EXISTS complaints (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('Academic', 'Infrastructure', 'IT & Network', 'Faculty & Grading', 'Campus Security', 'Other')),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
        is_anonymous INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'under_review', 'resolved', 'dismissed')),
        resolution_note TEXT DEFAULT '',
        handled_by INTEGER,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (handled_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS homework_assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        teacher_id INTEGER NOT NULL,
        subject TEXT NOT NULL,
        faculty TEXT NOT NULL DEFAULT 'BSc.CSIT',
        semester TEXT NOT NULL DEFAULT '5th Semester',
        title TEXT NOT NULL,
        instructions TEXT NOT NULL,
        due_date TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS homework_submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        assignment_id INTEGER NOT NULL,
        student_id INTEGER NOT NULL,
        submission_text TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'completed', 'not_done')),
        grade TEXT DEFAULT '',
        teacher_remark TEXT DEFAULT '',
        submitted_at TEXT,
        reviewed_by INTEGER,
        reviewed_at TEXT,
        UNIQUE(assignment_id, student_id),
        FOREIGN KEY (assignment_id) REFERENCES homework_assignments(id) ON DELETE CASCADE,
        FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS programming_lessons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        track TEXT NOT NULL CHECK (track IN ('JavaScript', 'Python', 'C & DSA', 'SQL')),
        title TEXT NOT NULL,
        difficulty TEXT NOT NULL CHECK (difficulty IN ('Beginner', 'Intermediate', 'Advanced')),
        description TEXT NOT NULL,
        starter_code TEXT NOT NULL,
        solution_hint TEXT NOT NULL,
        expected_output TEXT NOT NULL,
        order_index INTEGER NOT NULL DEFAULT 1,
        created_by INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS programming_progress (
        user_id INTEGER NOT NULL,
        lesson_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
        last_code TEXT DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, lesson_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (lesson_id) REFERENCES programming_lessons(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_complaints_user ON complaints(user_id);
      CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
      CREATE INDEX IF NOT EXISTS idx_hw_submissions_student ON homework_submissions(student_id);
    `,
  },
  {
    id: '003',
    name: 'class_attendance_ledger',
    sql: `
      CREATE TABLE IF NOT EXISTS class_attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        subject TEXT NOT NULL,
        attendance_date TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late')),
        note TEXT DEFAULT '',
        marked_by INTEGER NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(student_id, subject, attendance_date),
        FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_class_attendance_student ON class_attendance(student_id);
      CREATE INDEX IF NOT EXISTS idx_class_attendance_date ON class_attendance(attendance_date DESC);
    `,
  },
  {
    id: '004',
    name: 'security_waf_2fa_backups',
    sql: `
      CREATE TABLE IF NOT EXISTS user_2fa (
        user_id INTEGER PRIMARY KEY,
        secret_base32 TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        recovery_codes_json TEXT NOT NULL DEFAULT '[]',
        verified_at TEXT DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS firewall_blocked_ips (
        ip TEXT PRIMARY KEY,
        reason TEXT NOT NULL,
        blocked_by INTEGER,
        expires_at TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS firewall_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        client_ip TEXT NOT NULL,
        method TEXT NOT NULL,
        path TEXT NOT NULL,
        rule_triggered TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'medium',
        cf_ray TEXT DEFAULT '',
        cf_country TEXT DEFAULT '',
        user_agent TEXT DEFAULT '',
        action_taken TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_firewall_events_created ON firewall_events(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_firewall_events_ip ON firewall_events(client_ip);
    `,
  },
  {
    id: '005',
    name: 'student_leave_applications',
    sql: `
      CREATE TABLE IF NOT EXISTS leave_applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        teacher_id INTEGER,
        subject TEXT DEFAULT '',
        absence_date TEXT NOT NULL,
        end_date TEXT DEFAULT '',
        reason_category TEXT NOT NULL CHECK (reason_category IN ('Medical / Illness', 'Family Emergency', 'College / Official Event', 'Travel / Transport', 'Personal / Other')),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
        reviewer_remark TEXT DEFAULT '',
        reviewed_by INTEGER,
        reviewed_at TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_leave_apps_student ON leave_applications(student_id);
      CREATE INDEX IF NOT EXISTS idx_leave_apps_status ON leave_applications(status);
      CREATE INDEX IF NOT EXISTS idx_leave_apps_date ON leave_applications(absence_date DESC);
    `,
  },
  {
    id: '006',
    name: 'admin_contact_desk',
    sql: `
      CREATE TABLE IF NOT EXISTS admin_contact_threads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_by INTEGER,
        initiated_by_role TEXT NOT NULL CHECK (initiated_by_role IN ('student', 'teacher', 'staff', 'admin', 'visitor')),
        target_type TEXT NOT NULL DEFAULT 'user' CHECK (target_type IN ('user', 'role_group', 'admin_office')),
        target_user_id INTEGER,
        target_role TEXT DEFAULT '',
        target_faculty TEXT DEFAULT '',
        visitor_name TEXT DEFAULT '',
        visitor_email TEXT DEFAULT '',
        visitor_phone TEXT DEFAULT '',
        category TEXT NOT NULL CHECK (category IN ('General Inquiry', 'Academic & Exam', 'Fee & Scholarship', 'ID & Verification', 'Disciplinary / Conduct', 'Attendance Follow-up', 'Emergency / Urgent')),
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
        subject TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'replied', 'resolved')),
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS admin_contact_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        thread_id INTEGER NOT NULL,
        sender_id INTEGER,
        sender_name TEXT NOT NULL,
        sender_role TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (thread_id) REFERENCES admin_contact_threads(id) ON DELETE CASCADE,
        FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_admin_contact_target_user ON admin_contact_threads(target_user_id);
      CREATE INDEX IF NOT EXISTS idx_admin_contact_created_by ON admin_contact_threads(created_by);
      CREATE INDEX IF NOT EXISTS idx_admin_contact_status ON admin_contact_threads(status);
      CREATE INDEX IF NOT EXISTS idx_admin_contact_msgs_thread ON admin_contact_messages(thread_id);
    `,
  },
  {
    id: '007',
    name: 'user_username',
    sql: `
      CREATE TABLE IF NOT EXISTS _noop_007 (id INTEGER PRIMARY KEY);
      DROP TABLE IF EXISTS _noop_007;
    `,
  },
];

export function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT id FROM migrations').all() as { id: string }[];
  const appliedSet = new Set(appliedRows.map((r) => r.id));

  for (const migration of MIGRATIONS) {
    if (!appliedSet.has(migration.id)) {
      db.transaction(() => {
        db.exec(migration.sql);
        db.prepare('INSERT INTO migrations (id, name) VALUES (?, ?)').run(migration.id, migration.name);
      })();
    }
  }

  // Ensure users.username column and unique index exist for username + password auth
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'username')) {
    db.exec("ALTER TABLE users ADD COLUMN username TEXT DEFAULT ''");
  }
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(LOWER(username)) WHERE username IS NOT NULL AND username != ''"
  );

  const usersMissingUsername = db
    .prepare("SELECT id, email FROM users WHERE username IS NULL OR TRIM(username) = ''")
    .all() as Array<{ id: number; email: string }>;
  if (usersMissingUsername.length > 0) {
    const checkTaken = db.prepare('SELECT id FROM users WHERE LOWER(username) = ? AND id != ?');
    const setUsername = db.prepare('UPDATE users SET username = ? WHERE id = ?');
    db.transaction(() => {
      for (const u of usersMissingUsername) {
        const rawPrefix = (u.email.split('@')[0] || `user${u.id}`)
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '_');
        let candidate = rawPrefix.length >= 3 ? rawPrefix.slice(0, 32) : `user_${u.id}`;
        if (checkTaken.get(candidate, u.id)) {
          candidate = `${candidate.slice(0, 24)}_${u.id}`;
        }
        setUsername.run(candidate, u.id);
      }
    })();
  }

  const defaultSecuritySettings: Array<[string, string]> = [
    ['enforce_https_redirect', 'true'],
    ['cloudflare_protection_mode', 'standard'],
    ['firewall_enabled', 'true'],
    ['firewall_rate_limit_rpm', '180'],
    ['strong_password_policy', 'true'],
    ['require_2fa_for_privileged', 'false'],
    ['admin_contact_email', 'administration@megacollege.edu.np'],
    ['admin_contact_phone', '+977-01-4490123'],
    ['admin_emergency_phone', '+977-9801002026'],
    ['admin_office_hours', 'Sun - Fri, 06:30 AM - 04:00 PM'],
    ['admin_office_location', 'Block A, Ground Floor — Central Administration Office, Mega College, Nepal'],
  ];
  const insertDefaultSetting = db.prepare('INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)');
  for (const [key, val] of defaultSecuritySettings) {
    insertDefaultSetting.run(key, val);
  }
}

export function seedDemoDatabase() {
  const userCount = (db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number }).count;
  if (userCount > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (full_name, email, password_hash, role, is_active, is_demo, avatar_initials)
    VALUES (?, ?, ?, ?, 1, 1, ?)
  `);

  const adminPass = process.env.ADMIN_DEMO_PASSCODE || 'MegaAdmin@2026';
  const demoPass = 'MegaDemo@2026';

  const adminRes = insertUser.run('Sujan Mehta (System Admin)', 'admin@megacollege.edu.np', hashPassword(adminPass), 'admin', 'SM');
  const teacherRes = insertUser.run('Prof. Priya Adhikari', 'priya.adhikari@megacollege.edu.np', hashPassword(demoPass), 'teacher', 'PA');
  const teacher2Res = insertUser.run('Er. Ramesh Poudel', 'ramesh.poudel@megacollege.edu.np', hashPassword(demoPass), 'teacher', 'RP');
  const staffRes = insertUser.run('Bikram Thapa', 'bikram.thapa@megacollege.edu.np', hashPassword(demoPass), 'staff', 'BT');
  const studentRes = insertUser.run('Aarav Shrestha', 'aarav.shrestha@megacollege.edu.np', hashPassword(demoPass), 'student', 'AS');
  const student2Res = insertUser.run('Sita Gurung', 'sita.gurung@megacollege.edu.np', hashPassword(demoPass), 'student', 'SG');

  const adminId = Number(adminRes.lastInsertRowid);
  const teacherId = Number(teacherRes.lastInsertRowid);
  const teacher2Id = Number(teacher2Res.lastInsertRowid);
  const staffId = Number(staffRes.lastInsertRowid);
  const studentId = Number(studentRes.lastInsertRowid);
  const student2Id = Number(student2Res.lastInsertRowid);

  db.prepare(`
    INSERT INTO student_profiles (user_id, student_code, faculty, semester, batch_year, phone, bio)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(studentId, 'MC-2024-0412', 'BSc.CSIT', '5th Semester', '2081 BS', '+977-9841002211', 'Focused on distributed systems, database architecture, and applied machine learning.');

  db.prepare(`
    INSERT INTO student_profiles (user_id, student_code, faculty, semester, batch_year, phone, bio)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(student2Id, 'MC-2024-0489', 'BCA', '4th Semester', '2081 BS', '+977-9841003344', 'Interested in full-stack software engineering and cloud security.');

  db.prepare(`
    INSERT INTO teacher_profiles (user_id, employee_code, department, subjects_json, qualification, office_hours)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    teacherId,
    'MC-FAC-0108',
    'Computer Science & Information Technology',
    JSON.stringify(['Data Structures & Algorithms', 'Database Management Systems', 'Artificial Intelligence']),
    'M.Sc. CSIT, Tribhuvan University',
    'Sun - Thu, 10:30 AM - 02:00 PM'
  );

  db.prepare(`
    INSERT INTO teacher_profiles (user_id, employee_code, department, subjects_json, qualification, office_hours)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    teacher2Id,
    'MC-FAC-0142',
    'Computer Engineering & Networks',
    JSON.stringify(['Computer Networks', 'Operating Systems', 'Software Engineering']),
    'M.E. Computer Engineering',
    'Sun - Fri, 09:00 AM - 01:00 PM'
  );

  db.prepare(`
    INSERT INTO staff_profiles (user_id, staff_code, department, shift_window, gate_assignment)
    VALUES (?, ?, ?, ?, ?)
  `).run(staffId, 'MC-STF-0034', 'Campus Operations & Gate Control', '06:30 AM - 02:30 PM', 'Main Gate A');

  // Seed System Settings
  const insertSetting = db.prepare('INSERT INTO system_settings (key, value, updated_by) VALUES (?, ?, ?)');
  insertSetting.run('campus_name', 'Mega College, Nepal', adminId);
  insertSetting.run('academic_session', '2083 BS / 2026 AD', adminId);
  insertSetting.run('qr_duplicate_window_minutes', '10', adminId);
  insertSetting.run('allow_student_registration', 'true', adminId);
  insertSetting.run('ai_doubt_assist_enabled', 'true', adminId);

  // Seed Demo Notices
  const insertNotice = db.prepare(`
    INSERT INTO notices (title, category, priority, target_role, content, published_by, event_date, is_pinned, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertNotice.run(
    '[Demo] BSc.CSIT & BCA Pre-Board Examination Schedule — 2083',
    'Exam',
    'urgent',
    'student',
    'Pre-board examinations for 3rd, 5th, and 7th semesters commence on Poush 14, 2083 at 07:00 AM in Academic Block B. Students must carry valid Mega College ID cards and complete QR gate verification 20 minutes before exam start.',
    adminId,
    '2026-12-29',
    1
  );
  insertNotice.run(
    '[Demo] Revised Morning Class Routine — CSIT 5th Semester',
    'Routine',
    'important',
    'all',
    'Database Management Systems lab sessions have been shifted to Computer Lab 2 (08:30 AM - 10:15 AM) every Tuesday and Thursday effective this week.',
    adminId,
    '2026-12-08',
    1
  );
  insertNotice.run(
    '[Demo] Winter AI & Cloud Architecture Workshop',
    'Workshop',
    'normal',
    'all',
    'Department of CSIT is hosting a hands-on technical workshop on practical RAG pipelines, SQL query optimization, and secure web deployment in Mega Auditorium.',
    teacherId,
    '2026-12-18',
    0
  );
  insertNotice.run(
    '[Demo] Udhauli Parva & Yomari Punhi Campus Holiday',
    'Holiday',
    'normal',
    'all',
    'Regular classes and administrative counters will remain closed for Udhauli Parva / Yomari Punhi. Digital library and online doubt portal remain accessible 24/7.',
    adminId,
    '2026-12-24',
    0
  );
  insertNotice.run(
    '[Demo] Main Gate A Smart QR Check-In Protocol Update',
    'Operational',
    'important',
    'staff',
    'Morning gate staff should verify pending QR entry scans within 15 minutes of arrival surges between 06:45 AM and 07:30 AM. Unverified scans must be flagged if physical ID fails inspection.',
    staffId,
    '2026-12-07',
    0
  );
  insertNotice.run(
    '[Demo] Annual Mega Tech Innovation Symposium 2026',
    'Event',
    'important',
    'all',
    'Call for student project abstracts across IoT, Applied AI, FinTech, and Smart Campus Systems. Submit team abstracts through your faculty advisor before Magh 05.',
    adminId,
    '2027-01-19',
    0
  );
  insertNotice.run(
    '[Demo] BBA & BBS Entrepreneurship Incubation Program',
    'Program',
    'normal',
    'student',
    'Applications are open for the 12-week Mega Entrepreneurship Lab mentored by Kathmandu industry founders and management faculty.',
    adminId,
    '2027-01-05',
    0
  );

  // Seed Demo Learning Resources
  const insertResource = db.prepare(`
    INSERT INTO learning_resources (title, subject, category, faculty, semester, description, content_url_or_summary, file_name, uploaded_by, views_count, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertResource.run(
    '[Demo] B-Tree & B+ Tree Indexing Complete Notes',
    'Database Management Systems',
    'Notes',
    'BSc.CSIT',
    '5th Semester',
    'Detailed notes covering disk block organization, B+ tree insertion, node splitting, range queries, and SQLite/PostgreSQL index performance tradeoffs.',
    'Key Concepts:\n1. B+ Trees store all record pointers only in leaf nodes, linked sequentially for fast O(log n + k) range scans.\n2. Order p defines maximum children per internal node.\n3. Minimum occupancy rule keeps nodes >= 50% full after deletions.\n4. Always align composite index column order with equality predicates first, range predicates second.',
    'dbms_bplus_tree_notes.pdf',
    teacherId,
    142
  );
  insertResource.run(
    '[Demo] Dijkstra, Bellman-Ford & Graph Traversal Lab Manual',
    'Data Structures & Algorithms',
    'Lab Manual',
    'BSc.CSIT',
    '3rd Semester',
    'Step-by-step C++/TypeScript implementation guide for shortest-path algorithms with complexity proofs and test cases.',
    'Lab Objectives:\n- Implement adjacency list representation using priority queues.\n- Contrast Dijkstra O((V+E) log V) non-negative weights against Bellman-Ford O(VE) negative-cycle detection.\n- Verify edge relaxation invariants across 5 benchmark graphs.',
    'dsa_graph_lab_manual.pdf',
    teacherId,
    98
  );
  insertResource.run(
    '[Demo] TCP Congestion Control & Subnetting Slides',
    'Computer Networks',
    'Slides',
    'BCA',
    '4th Semester',
    'Visual lecture slides explaining AIMD, Slow Start, Fast Retransmit, CIDR VLSM calculation, and NAT traversal.',
    'Slide Highlights:\n- Slow Start doubles cwnd per RTT until ssthresh.\n- Fast Recovery enters on 3 duplicate ACKs without dropping cwnd to 1 MSS.\n- VLSM step: sort subnets descending by host count before assigning CIDR masks.',
    'cn_tcp_vlsm_slides.pptx',
    teacher2Id,
    117
  );
  insertResource.run(
    '[Demo] CPU Scheduling & Deadlock Prevention Past Paper Set',
    'Operating Systems',
    'Past Paper',
    'BSc.CSIT',
    '4th Semester',
    'Solved TU board questions (2078-2082) covering Banker Algorithm, SRTF Gantt charts, and virtual page replacement.',
    'Solved Problems Included:\n1. Banker Safety Sequence verification matrix.\n2. Belady Anomaly demonstration on FIFO vs LRU page frames.\n3. Multi-level feedback queue starvation mitigation using aging.',
    'os_tu_past_papers_solved.pdf',
    teacher2Id,
    205
  );
  insertResource.run(
    '[Demo] Search Heuristics & Minimax Alpha-Beta Reference',
    'Artificial Intelligence',
    'Reference',
    'BSc.CSIT',
    '5th Semester',
    'Concise reference sheet on A* admissibility, consistency, hill climbing local maxima, and alpha-beta pruning cutoffs.',
    'Admissibility Condition: h(n) <= h*(n) for all nodes n.\nConsistency (Monotonicity): h(n) <= c(n, a, n\') + h(n\').\nAlpha-Beta Pruning preserves optimal Minimax decision while reducing worst-case O(b^m) branching to O(b^(m/2)) under ideal move ordering.',
    'ai_search_reference.md',
    teacherId,
    84
  );

  // Seed Demo Questions & Teacher Answers
  const insertQuestion = db.prepare(`
    INSERT INTO questions (student_id, subject, ai_category, title, body, images_json, status, ai_draft_answer, ai_model_used, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?, 1, datetime('now', ?))
  `);

  const q1 = insertQuestion.run(
    studentId,
    'Database Management Systems',
    'Query Optimization & Indexing',
    '[Demo] Why does a B+ Tree outperform a standard Binary Search Tree for disk-based database indexes?',
    'In our DBMS lecture we saw B+ trees have a high branching factor. Can someone clarify why databases do not just use an AVL or Red-Black tree stored on SSD/disk?',
    'answered',
    'A B+ Tree is designed around disk page/block sizes (typically 4KB-16KB). Because each node holds hundreds of keys, tree height stays 3-4 levels even for millions of rows, minimizing expensive disk I/O seeks compared to binary trees that require O(log2 N) pointer hops across pages.',
    'Local Academic Index (Demo Seed)',
    '-3 days'
  );

  db.prepare(`
    INSERT INTO answers (question_id, teacher_id, body, is_ai_verified, created_at)
    VALUES (?, ?, ?, 1, datetime('now', '-2 days'))
  `).run(
    Number(q1.lastInsertRowid),
    teacherId,
    'Great question, Aarav. Two core hardware reasons apply here:\n1. Page Locality: Storage engines read/write fixed 4KB-16KB pages. A B+ tree packs hundreds of keys into a single page, keeping tree height around 3-4 levels even for 100M+ rows.\n2. Sequential Leaf Links: All data pointers reside in doubly-linked leaf nodes, so SQL range queries (BETWEEN, >=) scan sequentially without climbing back up internal nodes.'
  );

  const q2 = insertQuestion.run(
    studentId,
    'Computer Networks',
    'Transport Layer Protocols',
    '[Demo] Difference between 3 duplicate ACKs and RTO timeout in TCP congestion control?',
    'When a packet is dropped, how does TCP Reno react differently when receiving 3 duplicate ACKs versus waiting for the Retransmission Timeout (RTO)?',
    'pending',
    '',
    '',
    '-1 day'
  );

  const q3 = insertQuestion.run(
    student2Id,
    'Operating Systems',
    'Concurrency & Synchronization',
    '[Demo] How does a Semaphore differ from a Mutex in kernel thread synchronization?',
    'Both mutexes and binary semaphores seem to take values 0 and 1. When is it mandatory to choose a mutex over a semaphore?',
    'answered',
    '',
    '',
    '-4 days'
  );

  db.prepare(`
    INSERT INTO answers (question_id, teacher_id, body, is_ai_verified, created_at)
    VALUES (?, ?, ?, 0, datetime('now', '-3 days'))
  `).run(
    Number(q3.lastInsertRowid),
    teacher2Id,
    'The critical distinction is ownership: a Mutex is strictly owned by the thread that locks it, meaning only that same thread can unlock it (preventing accidental release by another thread and enabling priority inheritance). A Semaphore is a signaling counter—one thread or interrupt handler can call signal/up while a different thread waits.'
  );

  insertQuestion.run(
    studentId,
    'Artificial Intelligence',
    'Informed Search Algorithms',
    '[Demo] When is an A* heuristic consistent vs only admissible?',
    'Can you provide a small 3-node graph example where h(n) is admissible (never overestimates) yet fails consistency (triangle inequality)?',
    'pending',
    '',
    '',
    '-6 hours'
  );

  // Seed Active Demo QR Tokens
  const insertToken = db.prepare(`
    INSERT INTO qr_tokens (code, gate_name, event_type, created_by, expires_at, is_active)
    VALUES (?, ?, ?, ?, datetime('now', '+24 hours'), 1)
  `);
  const tEntry = insertToken.run('MEGA-GATE-A-ENTRY-2026', 'Main Gate A', 'entry', staffId);
  const tExit = insertToken.run('MEGA-GATE-A-EXIT-2026', 'Main Gate A', 'exit', staffId);
  insertToken.run('MEGA-LIB-ENTRY-2026', 'Digital Library Wing', 'entry', staffId);

  // Seed Demo QR Records across last 6 days for rich live Analytics charts
  const insertQrRecord = db.prepare(`
    INSERT INTO qr_records (user_id, qr_token_id, gate_name, event_type, status, scanned_at, verified_by, verified_at, correction_note, is_demo)
    VALUES (?, ?, ?, ?, ?, datetime('now', ?), ?, ?, ?, 1)
  `);

  const entryTokenId = Number(tEntry.lastInsertRowid);
  const exitTokenId = Number(tExit.lastInsertRowid);

  insertQrRecord.run(studentId, entryTokenId, 'Main Gate A', 'entry', 'verified', '-5 days', staffId, new Date(Date.now() - 5 * 86400000).toISOString(), '');
  insertQrRecord.run(studentId, exitTokenId, 'Main Gate A', 'exit', 'verified', '-5 days', staffId, new Date(Date.now() - 5 * 86400000).toISOString(), '');
  insertQrRecord.run(student2Id, entryTokenId, 'Main Gate A', 'entry', 'verified', '-4 days', staffId, new Date(Date.now() - 4 * 86400000).toISOString(), '');
  insertQrRecord.run(studentId, entryTokenId, 'Main Gate A', 'entry', 'verified', '-3 days', staffId, new Date(Date.now() - 3 * 86400000).toISOString(), '');
  insertQrRecord.run(studentId, exitTokenId, 'Main Gate A', 'exit', 'corrected', '-3 days', staffId, new Date(Date.now() - 3 * 86400000).toISOString(), 'Adjusted from Library Wing to Main Gate A after evening lab.');
  insertQrRecord.run(student2Id, entryTokenId, 'Digital Library Wing', 'entry', 'verified', '-2 days', staffId, new Date(Date.now() - 2 * 86400000).toISOString(), '');
  insertQrRecord.run(studentId, entryTokenId, 'Main Gate A', 'entry', 'verified', '-1 day', staffId, new Date(Date.now() - 1 * 86400000).toISOString(), '');
  insertQrRecord.run(student2Id, entryTokenId, 'Main Gate A', 'entry', 'pending_verification', '-25 minutes', null, null, '');

  // Seed Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, title, message, link_tab, is_read)
    VALUES (?, ?, ?, ?, 0)
  `);
  insertNotif.run(studentId, 'Teacher Answered Your Doubt', 'Prof. Priya Adhikari answered your DBMS B+ Tree indexing question.', 'questions');
  insertNotif.run(studentId, 'Pre-Board Schedule Posted', 'Check urgent Exam Notice for 5th Semester Pre-Board dates.', 'notices');
  insertNotif.run(teacherId, 'New Pending Doubt in Computer Networks', 'Aarav Shrestha asked about TCP 3 duplicate ACKs vs RTO.', 'questions');
  insertNotif.run(staffId, '1 Scan Awaiting Gate Verification', 'Sita Gurung scanned Main Gate A entry 25 minutes ago.', 'verification');

  // Seed Initial Audit Log
  db.prepare(`
    INSERT INTO audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, details, ip_address)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(adminId, 'admin@megacollege.edu.np', 'admin', 'SYSTEM_BOOTSTRAP', 'database', '001', 'Initialized MEGA ONE relational schema and seeded demonstration ecosystem.', '127.0.0.1');
}

export function seedEdTechExtensions() {
  const lessonCount = (db.prepare('SELECT COUNT(*) as c FROM programming_lessons').get() as { c: number }).c;
  if (lessonCount > 0) return;

  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as { id: number } | undefined;
  const teacher = db.prepare("SELECT id FROM users WHERE role = 'teacher' LIMIT 1").get() as { id: number } | undefined;
  const student1 = db.prepare("SELECT id FROM users WHERE email = 'aarav.shrestha@megacollege.edu.np'").get() as { id: number } | undefined;
  const student2 = db.prepare("SELECT id FROM users WHERE email = 'sita.gurung@megacollege.edu.np'").get() as { id: number } | undefined;
  const staff = db.prepare("SELECT id FROM users WHERE role = 'staff' LIMIT 1").get() as { id: number } | undefined;

  if (!admin || !teacher || !student1) return;

  // Seed Demo Complaints
  const insertComplaint = db.prepare(`
    INSERT INTO complaints (user_id, category, title, description, priority, is_anonymous, status, resolution_note, handled_by, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?))
  `);

  insertComplaint.run(
    student1.id,
    'IT & Network',
    '[Demo] Lab 2 Wi-Fi Drops During DBMS Practical Sessions',
    'The wireless access point near workstations 12-18 in Computer Lab 2 disconnects intermittently between 08:30 AM and 10:00 AM.',
    'high',
    0,
    'under_review',
    'IT Maintenance team inspected AP-04 and scheduled firmware + channel reconfiguration.',
    staff?.id ?? admin.id,
    '-2 days'
  );
  insertComplaint.run(
    student2?.id ?? student1.id,
    'Infrastructure',
    '[Demo] Drinking Water Dispenser Filter Replacement in Block B',
    'The second-floor water dispenser in Academic Block B has low flow and needs a filter cartridge check.',
    'normal',
    1,
    'resolved',
    'Filter cartridge replaced and sanitized by Campus Operations.',
    staff?.id ?? admin.id,
    '-4 days'
  );
  insertComplaint.run(
    student1.id,
    'Academic',
    '[Demo] Request for Additional Past Paper Solutions in Operating Systems',
    'Would appreciate solved numerical examples for Banker Algorithm and multi-level feedback scheduling before pre-boards.',
    'normal',
    0,
    'submitted',
    '',
    null,
    '-5 hours'
  );

  // Seed Demo Homework Assignments & Submissions (including completed and not_done records)
  const insertHw = db.prepare(`
    INSERT INTO homework_assignments (teacher_id, subject, faculty, semester, title, instructions, due_date, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?))
  `);

  const hw1 = insertHw.run(
    teacher.id,
    'Database Management Systems',
    'BSc.CSIT',
    '5th Semester',
    '[Demo] Assignment 3: Normalize Campus Library Schema to BCNF',
    'Given the unnormalized LibraryLoan(LoanID, StudentID, StudentName, BookISBN, BookTitle, Author, IssueDate), decompose into 1NF, 2NF, 3NF, and BCNF with functional dependencies.',
    '2026-12-04',
    '-6 days'
  );
  const hw2 = insertHw.run(
    teacher.id,
    'Data Structures & Algorithms',
    'BSc.CSIT',
    '5th Semester',
    '[Demo] Assignment 4: Implement Binary Search Tree & Inorder Traversal',
    'Write insert() and inorderTraversal() functions and verify sorted output on 6 sample integers.',
    '2026-12-05',
    '-4 days'
  );
  const hw3 = insertHw.run(
    teacher.id,
    'Artificial Intelligence',
    'BSc.CSIT',
    '5th Semester',
    '[Demo] Assignment 5: A* Heuristic Admissibility Proof',
    'Submit a 1-page trace comparing Uniform Cost Search and A* on a 6-node Kathmandu campus graph.',
    '2026-12-12',
    '-1 day'
  );

  const insertSub = db.prepare(`
    INSERT INTO homework_submissions (assignment_id, student_id, submission_text, status, grade, teacher_remark, submitted_at, reviewed_by, reviewed_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now', ?), ?, datetime('now', ?))
  `);

  insertSub.run(
    Number(hw1.lastInsertRowid),
    student1.id,
    'Decomposed into Students(StudentID, StudentName), Books(BookISBN, BookTitle, Author), and Loans(LoanID, StudentID, BookISBN, IssueDate). All determinants are candidate keys (BCNF satisfied).',
    'completed',
    'A (19/20)',
    'Clean functional dependency notation and lossless join verification.',
    '-5 days',
    teacher.id,
    '-4 days'
  );

  // Explicit "Did Not Do Homework" (not_done) demo record for accountability demonstration
  insertSub.run(
    Number(hw2.lastInsertRowid),
    student1.id,
    '',
    'not_done',
    '0/20',
    'Homework not submitted before deadline (marked Not Done in class log).',
    '-2 days',
    teacher.id,
    '-2 days'
  );

  if (student2) {
    insertSub.run(
      Number(hw1.lastInsertRowid),
      student2.id,
      '',
      'not_done',
      '0/20',
      'Missing submission — follow-up scheduled during lab hour.',
      '-4 days',
      teacher.id,
      '-3 days'
    );
    insertSub.run(
      Number(hw2.lastInsertRowid),
      student2.id,
      'Implemented BSTNode class with recursive insert and inorder traversal returning sorted array [3, 7, 10, 15, 21].',
      'completed',
      'A+ (20/20)',
      'Excellent edge-case handling.',
      '-3 days',
      teacher.id,
      '-2 days'
    );
  }

  // Seed Interactive Programming Lessons
  const insertLesson = db.prepare(`
    INSERT INTO programming_lessons (track, title, difficulty, description, starter_code, solution_hint, expected_output, order_index, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertLesson.run(
    'JavaScript',
    '01. Array Filtering & Campus GPA Calculator',
    'Beginner',
    'Write a JavaScript function that filters passing marks (>= 40) from an array and logs the average score using console.log(). Live JS executes directly in your browser sandbox.',
    `const marks = [78, 34, 86, 92, 65];\nconst passing = marks.filter(m => m >= 40);\nconst avg = passing.reduce((a, b) => a + b, 0) / passing.length;\nconsole.log("Passing count:", passing.length);\nconsole.log("Average:", avg.toFixed(1));`,
    'Use Array.prototype.filter() for >= 40, then reduce() divided by passing.length.',
    'Passing count: 4\nAverage: 80.3',
    1,
    teacher.id
  );
  insertLesson.run(
    'JavaScript',
    '02. Binary Search on Sorted Student IDs',
    'Intermediate',
    'Implement iterative Binary Search in O(log n) to locate target student ID 2045 in a sorted array and print its index.',
    `function binarySearch(arr, target) {\n  let lo = 0, hi = arr.length - 1;\n  while (lo <= hi) {\n    const mid = Math.floor((lo + hi) / 2);\n    if (arr[mid] === target) return mid;\n    if (arr[mid] < target) lo = mid + 1;\n    else hi = mid - 1;\n  }\n  return -1;\n}\nconst ids = [1012, 1044, 2045, 2098, 3011];\nconsole.log("Found at index:", binarySearch(ids, 2045));`,
    'Check arr[mid] === target; move lo = mid + 1 if smaller, hi = mid - 1 if larger.',
    'Found at index: 2',
    2,
    teacher.id
  );
  insertLesson.run(
    'Python',
    '03. Python Dictionaries: Subject Attendance Tracker',
    'Beginner',
    'Practice Python dictionary iteration and f-string formatting to summarize attended lectures per subject.',
    `attendance = {"DBMS": 24, "AI": 22, "Networks": 19}\ntotal_classes = 25\nfor subject, attended in attendance.items():\n    pct = (attended / total_classes) * 100\n    print(f"{subject}: {pct:.0f}%")`,
    'Iterate with .items() and divide attended by total_classes * 100.',
    'DBMS: 96%\nAI: 88%\nNetworks: 76%',
    3,
    teacher.id
  );
  insertLesson.run(
    'C & DSA',
    '04. C Stack Push/Pop Trace for Expression Parsing',
    'Intermediate',
    'Trace LIFO stack operations in C using an array-based stack with top pointer initialization at -1.',
    `#include <stdio.h>\nint stack[5], top = -1;\nvoid push(int v) { stack[++top] = v; }\nint pop() { return stack[top--]; }\nint main() {\n  push(10); push(20); push(30);\n  printf("Popped: %d\\n", pop());\n  printf("Top now: %d\\n", stack[top]);\n  return 0;\n}`,
    'push increments top first; pop returns stack[top] then decrements top.',
    'Popped: 30\nTop now: 20',
    4,
    teacher.id
  );
  insertLesson.run(
    'SQL',
    '05. SQL Joins: Pending Student Doubts Report',
    'Intermediate',
    'Write an INNER JOIN query linking questions and users to list pending academic doubts ordered newest first.',
    `SELECT u.full_name, q.subject, q.title\nFROM questions q\nJOIN users u ON u.id = q.student_id\nWHERE q.status = 'pending'\nORDER BY q.created_at DESC;`,
    'Match q.student_id = u.id and filter WHERE q.status = \'pending\'.',
    'Returns student name, subject, and title for all pending doubts.',
    5,
    teacher.id
  );
  insertLesson.run(
    'JavaScript',
    '06. Recursion: Fibonacci & Memoization',
    'Advanced',
    'Optimize naive recursive Fibonacci from O(2^n) to O(n) using a JavaScript Map memo cache.',
    `function fib(n, memo = new Map()) {\n  if (n <= 1) return n;\n  if (memo.has(n)) return memo.get(n);\n  const val = fib(n - 1, memo) + fib(n - 2, memo);\n  memo.set(n, val);\n  return val;\n}\nconsole.log("fib(10):", fib(10));`,
    'Store computed fib(n) in memo before returning so each subproblem computes once.',
    'fib(10): 55',
    6,
    teacher.id
  );

  // Mark lesson 1 completed for demo student
  db.prepare(`
    INSERT INTO programming_progress (user_id, lesson_id, status, last_code)
    VALUES (?, 1, 'completed', 'console.log("Passing count:", 4);')
  `).run(student1.id);
}

export function seedClassAttendance() {
  const count = (db.prepare('SELECT COUNT(*) as c FROM class_attendance').get() as { c: number }).c;
  if (count > 0) return;

  const teacher = db.prepare("SELECT id FROM users WHERE role = 'teacher' LIMIT 1").get() as { id: number } | undefined;
  const student1 = db.prepare("SELECT id FROM users WHERE email = 'aarav.shrestha@megacollege.edu.np'").get() as { id: number } | undefined;
  const student2 = db.prepare("SELECT id FROM users WHERE email = 'sita.gurung@megacollege.edu.np'").get() as { id: number } | undefined;

  if (!teacher || !student1) return;

  const insertAtt = db.prepare(`
    INSERT INTO class_attendance (student_id, subject, attendance_date, status, note, marked_by, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);

  insertAtt.run(student1.id, 'Database Management Systems', '2026-12-03', 'present', 'Attended B+ Tree lab practical.', teacher.id);
  insertAtt.run(student1.id, 'Artificial Intelligence', '2026-12-04', 'present', 'Submitted A* trace exercise.', teacher.id);
  insertAtt.run(student1.id, 'Computer Networks', '2026-12-05', 'late', 'Arrived 10 mins after TCP Reno lecture began.', teacher.id);
  insertAtt.run(student1.id, 'Data Structures & Algorithms', '2026-12-06', 'present', 'Completed BST traversal walkthrough.', teacher.id);

  if (student2) {
    insertAtt.run(student2.id, 'Database Management Systems', '2026-12-03', 'present', 'Lab session completed.', teacher.id);
    insertAtt.run(student2.id, 'Operating Systems', '2026-12-05', 'absent', 'Informed medical leave.', teacher.id);
    insertAtt.run(student2.id, 'Data Structures & Algorithms', '2026-12-06', 'present', 'Present in morning lecture.', teacher.id);
  }
}

export function seedLeaveApplications() {
  const count = (db.prepare('SELECT COUNT(*) as c FROM leave_applications').get() as { c: number }).c;
  if (count > 0) return;

  const teacher = db.prepare("SELECT id FROM users WHERE role = 'teacher' LIMIT 1").get() as { id: number } | undefined;
  const student1 = db.prepare("SELECT id FROM users WHERE email = 'aarav.shrestha@megacollege.edu.np'").get() as { id: number } | undefined;
  const student2 = db.prepare("SELECT id FROM users WHERE email = 'sita.gurung@megacollege.edu.np'").get() as { id: number } | undefined;

  if (!teacher || !student1) return;

  const insertApp = db.prepare(`
    INSERT INTO leave_applications (
      student_id, teacher_id, subject, absence_date, end_date, reason_category,
      title, description, status, reviewer_remark, reviewed_by, reviewed_at, is_demo, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?))
  `);

  insertApp.run(
    student1.id,
    teacher.id,
    'Database Management Systems',
    '2026-12-06',
    '2026-12-06',
    'Medical / Illness',
    '[Demo] Absence Today Due to High Fever & Clinic Visit',
    'Respected Ma\'am, I am unable to attend today\'s morning DBMS lecture and lab session due to sudden high fever and a scheduled clinic checkup. I will review the B+ Tree notes and submit the lab exercise tomorrow.',
    'pending',
    '',
    null,
    null,
    '-2 hours'
  );

  if (student2) {
    insertApp.run(
      student2.id,
      teacher.id,
      'Operating Systems',
      '2026-12-05',
      '2026-12-05',
      'Medical / Illness',
      '[Demo] Medical Leave Request for Operating Systems Lecture',
      'Dear Sir/Ma\'am, I had a migraine and doctor appointment on 2026-12-05 and could not attend the Operating Systems class. Kindly accept my absence application.',
      'accepted',
      'Accepted. Medical leave noted in class attendance ledger. Please collect the CPU scheduling handout.',
      teacher.id,
      new Date(Date.now() - 86400000).toISOString(),
      '-1 day'
    );
  }
}

export function seedAdminContactThreads() {
  const count = (db.prepare('SELECT COUNT(*) as c FROM admin_contact_threads').get() as { c: number }).c;
  if (count > 0) return;

  const admin = db.prepare("SELECT id, full_name FROM users WHERE role = 'admin' LIMIT 1").get() as
    | { id: number; full_name: string }
    | undefined;
  const teacher = db.prepare("SELECT id, full_name FROM users WHERE role = 'teacher' LIMIT 1").get() as
    | { id: number; full_name: string }
    | undefined;
  const student1 = db.prepare("SELECT id, full_name FROM users WHERE email = 'aarav.shrestha@megacollege.edu.np'").get() as
    | { id: number; full_name: string }
    | undefined;

  if (!admin || !student1) return;

  const insertThread = db.prepare(`
    INSERT INTO admin_contact_threads (
      created_by, initiated_by_role, target_type, target_user_id, target_role, target_faculty,
      category, priority, subject, status, is_demo, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?), datetime('now', ?))
  `);

  const insertMsg = db.prepare(`
    INSERT INTO admin_contact_messages (thread_id, sender_id, sender_name, sender_role, body, created_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', ?))
  `);

  const t1 = insertThread.run(
    admin.id,
    'admin',
    'user',
    student1.id,
    'student',
    'BSc.CSIT',
    'Academic & Exam',
    'important',
    '[Demo] Pre-Board Admit Card & Student ID Verification',
    'replied',
    '-2 days',
    '-1 day'
  );
  const t1Id = Number(t1.lastInsertRowid);
  insertMsg.run(
    t1Id,
    admin.id,
    admin.full_name,
    'admin',
    'Dear Aarav, please visit Central Administration (Block A) before Poush 10 with your Student ID (MC-2024-0412) to collect your Pre-Board Exam Admit Card.',
    '-2 days'
  );
  insertMsg.run(
    t1Id,
    student1.id,
    student1.full_name,
    'student',
    'Thank you Sir! I will visit Block A tomorrow after the morning DBMS lab session to collect it.',
    '-1 day'
  );

  if (teacher) {
    const t2 = insertThread.run(
      admin.id,
      'admin',
      'user',
      teacher.id,
      'teacher',
      '',
      'Academic & Exam',
      'normal',
      '[Demo] BSc.CSIT 5th Semester Exam Moderation Meeting',
      'open',
      '-1 day',
      '-1 day'
    );
    insertMsg.run(
      Number(t2.lastInsertRowid),
      admin.id,
      admin.full_name,
      'admin',
      'Respected Prof. Priya, Administration has scheduled the Pre-Board question paper moderation review on Thursday at 11:30 AM in Conference Room 2. Please reply if you need a time adjustment.',
      '-1 day'
    );
  }

  const t3 = insertThread.run(
    admin.id,
    'admin',
    'role_group',
    null,
    'student',
    '',
    'Fee & Scholarship',
    'important',
    '[Demo] Merit Scholarship Renewal & Administration Helpdesk Hours',
    'open',
    '-6 hours',
    '-6 hours'
  );
  insertMsg.run(
    Number(t3.lastInsertRowid),
    admin.id,
    admin.full_name,
    'admin',
    'All scholarship holders for 2083 BS are requested to submit renewal transcripts at Administration Desk (Block A, Ground Floor) between 07:00 AM and 03:00 PM. You may also message Administration directly from your portal.',
    '-6 hours'
  );
}




