import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { logAudit } from './auth.ts';
import { BACKUPS_DIR, db } from './db.ts';

// ---------------- RUNTIME SECRET FOR 2FA CHALLENGE TOKENS ----------------

const CHALLENGE_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// ---------------- SYSTEM SECURITY SETTINGS CACHE ----------------

export function getSecuritySetting(key: string, fallback: string): string {
  try {
    const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined;
    return row ? row.value : fallback;
  } catch {
    return fallback;
  }
}

// ---------------- STRONG PASSWORD POLICY ----------------

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password123',
  '12345678',
  '123456789',
  'qwerty123',
  'admin123',
  'letmein123',
  'welcome123',
  'megacollege',
  'megaone123',
]);

export function validateStrongPassword(password: string): { ok: boolean; error?: string } {
  const enforceStrong = getSecuritySetting('strong_password_policy', 'true') !== 'false';
  if (typeof password !== 'string' || password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { ok: false, error: 'Password must not exceed 128 characters.' };
  }
  if (!enforceStrong) {
    return { ok: true };
  }

  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) {
    return { ok: false, error: 'This password is too common. Choose a stronger password.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { ok: false, error: 'Strong password policy requires at least 1 uppercase letter (A-Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { ok: false, error: 'Strong password policy requires at least 1 lowercase letter (a-z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { ok: false, error: 'Strong password policy requires at least 1 number (0-9).' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { ok: false, error: 'Strong password policy requires at least 1 special character (e.g. ! @ # $ %).' };
  }
  return { ok: true };
}

// ---------------- RFC 6238 TOTP TWO-FACTOR AUTHENTICATION ----------------

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(numBytes = 20): string {
  const bytes = crypto.randomBytes(numBytes);
  let bits = '';
  for (const byte of bytes) {
    bits += byte.toString(2).padStart(8, '0');
  }
  let out = '';
  for (let i = 0; i < bits.length; i += 5) {
    const chunk = bits.slice(i, i + 5).padEnd(5, '0');
    out += BASE32_ALPHABET[parseInt(chunk, 2)];
  }
  return out;
}

function decodeBase32(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx !== -1) bits += idx.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secretBase32: string, stepOffset = 0, timestampMs = Date.now()): string {
  const counter = Math.floor(timestampMs / 1000 / 30) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const key = decodeBase32(secretBase32);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(codeInt % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, submittedCode: string): boolean {
  const clean = submittedCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  for (const offset of [-1, 0, 1]) {
    const expected = generateTotpCode(secretBase32, offset);
    if (crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email: string, secretBase32: string): string {
  const issuer = encodeURIComponent('MEGA ONE');
  const label = encodeURIComponent(`MEGA ONE:${email}`);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateRecoveryCodes(count = 6): { plain: string[]; hashed: string[] } {
  const plain: string[] = [];
  const hashed: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = `${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    plain.push(raw);
    hashed.push(crypto.createHash('sha256').update(raw).digest('hex'));
  }
  return { plain, hashed };
}

export function consumeRecoveryCode(userId: number, submittedCode: string): boolean {
  const clean = submittedCode.trim().toUpperCase();
  if (!clean) return false;
  const row = db.prepare('SELECT recovery_codes_json FROM user_2fa WHERE user_id = ? AND enabled = 1').get(userId) as
    | { recovery_codes_json: string }
    | undefined;
  if (!row) return false;

  let hashes: string[] = [];
  try {
    hashes = JSON.parse(row.recovery_codes_json || '[]');
  } catch {
    return false;
  }
  const targetHash = crypto.createHash('sha256').update(clean).digest('hex');
  const idx = hashes.indexOf(targetHash);
  if (idx === -1) return false;

  const remaining = hashes.filter((_, i) => i !== idx);
  db.prepare("UPDATE user_2fa SET recovery_codes_json = ?, updated_at = datetime('now') WHERE user_id = ?").run(
    JSON.stringify(remaining),
    userId
  );
  return true;
}

export function create2faChallengeToken(userId: number): string {
  const payload = {
    uid: userId,
    purpose: '2fa_challenge',
    exp: Date.now() + 5 * 60 * 1000, // 5 minutes
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', CHALLENGE_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verify2faChallengeToken(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', CHALLENGE_SECRET).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (payload.purpose !== '2fa_challenge' || !payload.uid || Date.now() > payload.exp) return null;
    return Number(payload.uid);
  } catch {
    return null;
  }
}

// ---------------- CLOUDFLARE & CLIENT CONTEXT ----------------

export interface ClientSecurityContext {
  clientIp: string;
  protocol: 'https' | 'http';
  isCloudflare: boolean;
  cfRay: string;
  cfCountry: string;
}

export function getClientSecurityContext(req: Request): ClientSecurityContext {
  const cfIp = typeof req.headers['cf-connecting-ip'] === 'string' ? req.headers['cf-connecting-ip'].trim() : '';
  const cfRay = typeof req.headers['cf-ray'] === 'string' ? req.headers['cf-ray'].trim() : '';
  const cfCountry = typeof req.headers['cf-ipcountry'] === 'string' ? req.headers['cf-ipcountry'].trim() : '';
  const cfVisitorRaw = typeof req.headers['cf-visitor'] === 'string' ? req.headers['cf-visitor'] : '';

  let cfScheme: string | null = null;
  if (cfVisitorRaw) {
    try {
      const parsed = JSON.parse(cfVisitorRaw);
      if (parsed && typeof parsed.scheme === 'string') cfScheme = parsed.scheme.toLowerCase();
    } catch {
      // ignore malformed header
    }
  }

  const forwardedProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
      : '';
  const protocol: 'https' | 'http' =
    req.secure || cfScheme === 'https' || forwardedProto === 'https' ? 'https' : 'http';

  const forwardedFor =
    typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  const clientIp = (cfIp || forwardedFor || req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);

  return {
    clientIp,
    protocol,
    isCloudflare: Boolean(cfRay || cfIp),
    cfRay: cfRay.slice(0, 64),
    cfCountry: cfCountry.slice(0, 12),
  };
}

function isLocalhostHost(req: Request): boolean {
  const host = (req.headers.host || '').toLowerCase();
  return (
    host.startsWith('localhost') ||
    host.startsWith('127.0.0.1') ||
    host.startsWith('[::1]')
  );
}

// ---------------- HTTPS & SECURITY HEADERS MIDDLEWARE ----------------

export function httpsAndHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  const ctx = getClientSecurityContext(req);

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-MegaOne-Edge', ctx.isCloudflare ? 'cloudflare-protected' : 'direct-shield');

  if (ctx.protocol === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }

  const enforceHttps = getSecuritySetting('enforce_https_redirect', 'true') !== 'false';
  const isForwardedPlainHttp =
    typeof req.headers['x-forwarded-proto'] === 'string' &&
    req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase() === 'http';

  if (enforceHttps && isForwardedPlainHttp && !isLocalhostHost(req) && req.path !== '/api/health') {
    const safeHost = (req.headers.host || '').replace(/[^a-zA-Z0-9.:-]/g, '');
    if (safeHost) {
      res.redirect(301, `https://${safeHost}${req.originalUrl}`);
      return;
    }
  }

  next();
}

// ---------------- CLOUDFLARE EDGE SHIELD & WAF FIREWALL ----------------

const SCANNER_UA_REGEX = /(sqlmap|nikto|nessus|masscan|zgrab|dirbuster|gobuster|wpscan|acunetix|netsparker|nmap)/i;
const PATH_TRAVERSAL_REGEX = /(\.\.[\\/]|%2e%2e|%252e|\0)/i;
const SQLI_PROBE_REGEX = /(\bunion\s+select\b|\bdrop\s+table\b|\bor\s+1\s*=\s*1\b|;\s*shutdown\b|sleep\(\d+\)|benchmark\(\d+,)/i;
const XSS_PROBE_REGEX = /(<script\b|javascript:|onerror\s*=|onload\s*=)/i;

const firewallRateBuckets = new Map<string, number[]>();

export function logFirewallEvent(params: {
  clientIp: string;
  method: string;
  path: string;
  ruleTriggered: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  cfRay?: string;
  cfCountry?: string;
  userAgent?: string;
  actionTaken: 'blocked' | 'rate_limited' | 'auto_banned';
}) {
  try {
    db.prepare(
      `INSERT INTO firewall_events (client_ip, method, path, rule_triggered, severity, cf_ray, cf_country, user_agent, action_taken)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.clientIp.slice(0, 64),
      params.method.slice(0, 12),
      params.path.slice(0, 200),
      params.ruleTriggered.slice(0, 100),
      params.severity,
      (params.cfRay || '').slice(0, 64),
      (params.cfCountry || '').slice(0, 12),
      (params.userAgent || '').slice(0, 180),
      params.actionTaken
    );
  } catch {
    // avoid crashing requests on log write
  }
}

export function blockIpAddress(ip: string, reason: string, blockedBy: number | null = null, minutes?: number) {
  const cleanIp = ip.trim().slice(0, 64);
  if (!cleanIp) return;
  const expiresSql = minutes && minutes > 0 ? new Date(Date.now() + minutes * 60 * 1000).toISOString() : '';
  db.prepare(
    `INSERT INTO firewall_blocked_ips (ip, reason, blocked_by, expires_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(ip) DO UPDATE SET reason = excluded.reason, blocked_by = excluded.blocked_by, expires_at = excluded.expires_at`
  ).run(cleanIp, reason.slice(0, 200), blockedBy, expiresSql);
}

export function unblockIpAddress(ip: string) {
  db.prepare('DELETE FROM firewall_blocked_ips WHERE ip = ?').run(ip.trim());
}

function isIpCurrentlyBlocked(ip: string): { blocked: boolean; reason?: string } {
  const row = db.prepare('SELECT reason, expires_at FROM firewall_blocked_ips WHERE ip = ?').get(ip) as
    | { reason: string; expires_at: string }
    | undefined;
  if (!row) return { blocked: false };
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM firewall_blocked_ips WHERE ip = ?').run(ip);
    return { blocked: false };
  }
  return { blocked: true, reason: row.reason };
}

function recordAndMaybeAutoBan(ctx: ClientSecurityContext, req: Request, rule: string, severity: 'medium' | 'high' | 'critical', ua: string) {
  const recentHits = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM firewall_events
         WHERE client_ip = ? AND created_at >= datetime('now', '-5 minutes')`
      )
      .get(ctx.clientIp) as { c: number }
  ).c;

  const isLocal = ctx.clientIp === '127.0.0.1' || ctx.clientIp === '::1' || ctx.clientIp === '::ffff:127.0.0.1';
  const willAutoBan = !isLocal && recentHits >= 4;

  logFirewallEvent({
    clientIp: ctx.clientIp,
    method: req.method,
    path: req.originalUrl,
    ruleTriggered: rule,
    severity,
    cfRay: ctx.cfRay,
    cfCountry: ctx.cfCountry,
    userAgent: ua,
    actionTaken: willAutoBan ? 'auto_banned' : 'blocked',
  });

  if (willAutoBan) {
    blockIpAddress(ctx.clientIp, `Auto-banned after repeated ${rule} probes`, null, 15);
  }
}

export function cloudflareAndFirewallMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/api/health') {
    next();
    return;
  }

  const firewallEnabled = getSecuritySetting('firewall_enabled', 'true') !== 'false';
  if (!firewallEnabled) {
    next();
    return;
  }

  const ctx = getClientSecurityContext(req);
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';

  // 1. Check explicit / auto IP blocklist
  const ipBlock = isIpCurrentlyBlocked(ctx.clientIp);
  if (ipBlock.blocked) {
    res.status(403).json({
      error: 'Access blocked by MEGA ONE Web Application Firewall.',
      code: 'WAF_IP_BLOCKED',
    });
    return;
  }

  // 2. Cloudflare strict origin guard (when configured by admin for Cloudflare-only ingress)
  const cfMode = getSecuritySetting('cloudflare_protection_mode', 'standard');
  if (cfMode === 'strict_origin' && !ctx.isCloudflare && !isLocalhostHost(req)) {
    logFirewallEvent({
      clientIp: ctx.clientIp,
      method: req.method,
      path: req.originalUrl,
      ruleTriggered: 'CLOUDFLARE_ORIGIN_BYPASS',
      severity: 'high',
      cfRay: ctx.cfRay,
      cfCountry: ctx.cfCountry,
      userAgent: ua,
      actionTaken: 'blocked',
    });
    res.status(403).json({
      error: 'Direct origin access rejected. Route traffic through Cloudflare edge protection.',
      code: 'CF_ORIGIN_GUARD',
    });
    return;
  }

  // 3. Global WAF burst rate limiter
  const rpmLimit = Math.max(30, Math.min(2000, Number(getSecuritySetting('firewall_rate_limit_rpm', '180')) || 180));
  const now = Date.now();
  const timestamps = (firewallRateBuckets.get(ctx.clientIp) || []).filter((t) => now - t < 60_000);
  if (timestamps.length >= rpmLimit) {
    logFirewallEvent({
      clientIp: ctx.clientIp,
      method: req.method,
      path: req.originalUrl,
      ruleTriggered: 'WAF_RATE_BURST_SHIELD',
      severity: 'medium',
      cfRay: ctx.cfRay,
      cfCountry: ctx.cfCountry,
      userAgent: ua,
      actionTaken: 'rate_limited',
    });
    res.setHeader('Retry-After', '60');
    res.status(429).json({ error: 'Request rate exceeded firewall threshold. Please wait a minute.', code: 'WAF_RATE_LIMIT' });
    return;
  }
  timestamps.push(now);
  firewallRateBuckets.set(ctx.clientIp, timestamps);

  // 4. Automated scanner / exploit bot User-Agent filter
  if (ua && SCANNER_UA_REGEX.test(ua)) {
    recordAndMaybeAutoBan(ctx, req, 'MALICIOUS_SCANNER_UA', 'high', ua);
    res.status(403).json({ error: 'Automated vulnerability scanner blocked by firewall.', code: 'WAF_BOT_SHIELD' });
    return;
  }

  // 5. Path traversal inspection on URL
  const decodedUrl = (() => {
    try {
      return decodeURIComponent(req.originalUrl || '');
    } catch {
      return req.originalUrl || '';
    }
  })();

  if (PATH_TRAVERSAL_REGEX.test(req.originalUrl || '') || PATH_TRAVERSAL_REGEX.test(decodedUrl)) {
    recordAndMaybeAutoBan(ctx, req, 'PATH_TRAVERSAL_PROBE', 'critical', ua);
    res.status(403).json({ error: 'Suspicious path traversal sequence blocked by firewall.', code: 'WAF_PATH_TRAVERSAL' });
    return;
  }

  // 6. Query-string & sensitive API body inspection (skipping code-learning/upload routes where SQL/JS snippets are legitimate)
  const isCodeOrUploadRoute =
    req.path.startsWith('/api/programming') ||
    req.path.startsWith('/api/ai/code-mentor') ||
    req.path.startsWith('/api/uploads') ||
    req.path.startsWith('/api/questions') ||
    req.path.startsWith('/api/answers') ||
    req.path.startsWith('/api/homework');

  const queryRaw = JSON.stringify(req.query || {});
  if (SQLI_PROBE_REGEX.test(queryRaw) || XSS_PROBE_REGEX.test(queryRaw)) {
    recordAndMaybeAutoBan(ctx, req, 'QUERY_INJECTION_PROBE', 'high', ua);
    res.status(403).json({ error: 'Malicious query payload blocked by firewall.', code: 'WAF_QUERY_BLOCKED' });
    return;
  }

  if (!isCodeOrUploadRoute && req.path.startsWith('/api/') && req.body && typeof req.body === 'object') {
    const bodyStr = JSON.stringify(req.body);
    if (SQLI_PROBE_REGEX.test(bodyStr) || XSS_PROBE_REGEX.test(bodyStr)) {
      recordAndMaybeAutoBan(ctx, req, 'PAYLOAD_INJECTION_PROBE', 'high', ua);
      res.status(403).json({ error: 'Potentially unsafe payload blocked by firewall.', code: 'WAF_PAYLOAD_BLOCKED' });
      return;
    }
  }

  next();
}

// ---------------- SANITIZED DATABASE BACKUP SNAPSHOTS ----------------

export function buildSanitizedDatabaseSnapshot() {
  return {
    exportedAt: new Date().toISOString(),
    platform: 'MEGA ONE — The Living Intelligence Network',
    institution: 'Mega College, Nepal',
    tables: {
      users: db.prepare('SELECT id, full_name, email, role, is_active, is_demo, avatar_initials, created_at FROM users').all(),
      student_profiles: db.prepare('SELECT * FROM student_profiles').all(),
      teacher_profiles: db.prepare('SELECT * FROM teacher_profiles').all(),
      staff_profiles: db.prepare('SELECT * FROM staff_profiles').all(),
      user_2fa_status: db.prepare('SELECT user_id, enabled, verified_at, updated_at FROM user_2fa').all(),
      questions: db.prepare('SELECT * FROM questions').all(),
      answers: db.prepare('SELECT * FROM answers').all(),
      notices: db.prepare('SELECT * FROM notices').all(),
      learning_resources: db.prepare('SELECT * FROM learning_resources').all(),
      qr_tokens: db.prepare('SELECT * FROM qr_tokens').all(),
      qr_records: db.prepare('SELECT * FROM qr_records').all(),
      notifications: db.prepare('SELECT * FROM notifications').all(),
      system_settings: db
        .prepare("SELECT * FROM system_settings WHERE key NOT LIKE 'session_cutoff_%'")
        .all(),
      complaints: db.prepare('SELECT * FROM complaints').all(),
      homework_assignments: db.prepare('SELECT * FROM homework_assignments').all(),
      homework_submissions: db.prepare('SELECT * FROM homework_submissions').all(),
      programming_lessons: db.prepare('SELECT * FROM programming_lessons').all(),
      programming_progress: db.prepare('SELECT * FROM programming_progress').all(),
      class_attendance: db.prepare('SELECT * FROM class_attendance').all(),
      leave_applications: db.prepare('SELECT * FROM leave_applications').all(),
      admin_contact_threads: db.prepare('SELECT * FROM admin_contact_threads').all(),
      admin_contact_messages: db.prepare('SELECT * FROM admin_contact_messages').all(),
      firewall_blocked_ips: db.prepare('SELECT * FROM firewall_blocked_ips').all(),
      firewall_events: db.prepare('SELECT * FROM firewall_events ORDER BY id DESC LIMIT 500').all(),
      audit_logs: db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 500').all(),
    },
  };
}

export function resolveSafeBackupPath(filename: string): string | null {
  if (!/^[a-zA-Z0-9_.-]+\.json$/.test(filename)) return null;
  const baseDir = path.resolve(BACKUPS_DIR);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

export function createServerBackupSnapshot(actor?: { id: number; email: string; role: string }, ipAddress?: string) {
  const snapshot = buildSanitizedDatabaseSnapshot();
  const payload = JSON.stringify(snapshot, null, 2);
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `mega-one-backup-${stamp}.json`;
  const targetPath = resolveSafeBackupPath(filename);
  if (!targetPath) {
    throw new Error('Invalid backup filename');
  }

  const envelope = JSON.stringify({ sha256, snapshot }, null, 2);
  fs.writeFileSync(targetPath, envelope, 'utf8');

  if (actor) {
    logAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DATABASE_BACKUP_SNAPSHOT',
      targetType: 'backup',
      details: `Created verified backup ${filename} (SHA-256: ${sha256.slice(0, 16)}...)`,
      ipAddress,
    });
  }

  return {
    filename,
    sha256,
    sizeBytes: Buffer.byteLength(envelope, 'utf8'),
    createdAt: snapshot.exportedAt,
  };
}

export function listServerBackups() {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  const files = fs.readdirSync(BACKUPS_DIR).filter((f) => f.endsWith('.json'));
  return files
    .map((filename) => {
      const full = resolveSafeBackupPath(filename);
      if (!full) return null;
      const stat = fs.statSync(full);
      let sha256 = '';
      let exportedAt = stat.mtime.toISOString();
      try {
        const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
        sha256 = parsed.sha256 || '';
        exportedAt = parsed.snapshot?.exportedAt || exportedAt;
      } catch {
        // ignore unreadable metadata
      }
      return {
        filename,
        sizeBytes: stat.size,
        sha256,
        createdAt: exportedAt,
      };
    })
    .filter((x): x is { filename: string; sizeBytes: number; sha256: string; createdAt: string } => Boolean(x))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function verifyServerBackup(filename: string): { valid: boolean; sha256: string; exportedAt?: string; error?: string } {
  const full = resolveSafeBackupPath(filename);
  if (!full || !fs.existsSync(full)) {
    return { valid: false, sha256: '', error: 'Backup file not found.' };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (!parsed?.sha256 || !parsed?.snapshot) {
      return { valid: false, sha256: '', error: 'Backup envelope is missing checksum or snapshot payload.' };
    }
    const recomputed = crypto.createHash('sha256').update(JSON.stringify(parsed.snapshot, null, 2)).digest('hex');
    const valid = recomputed === parsed.sha256;
    return {
      valid,
      sha256: recomputed,
      exportedAt: parsed.snapshot.exportedAt,
      error: valid ? undefined : 'SHA-256 checksum mismatch detected.',
    };
  } catch {
    return { valid: false, sha256: '', error: 'Corrupted JSON backup file.' };
  }
}
