import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

// Runtime-generated fallback secret when SESSION_SECRET env var is unset
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

// Revoked session IDs (jti) kept in memory for explicit logout invalidation
const revokedTokens = new Set<string>();

export type UserRole = 'student' | 'teacher' | 'staff' | 'admin';

export interface AuthUser {
  id: number;
  full_name: string;
  username?: string;
  email: string;
  role: UserRole;
  is_active: number;
  is_demo: number;
  avatar_initials: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  tokenJti?: string;
}

interface TokenPayload {
  uid: number;
  role: UserRole;
  jti: string;
  iat: number;
  exp: number;
}

const userMinIatCache = new Map<number, number>();

export function getUserMinIat(userId: number): number {
  const cached = userMinIatCache.get(userId);
  if (cached !== undefined) return cached;
  try {
    const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(`session_cutoff_${userId}`) as
      | { value: string }
      | undefined;
    const parsed = row ? Number(row.value) : 0;
    const valid = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    userMinIatCache.set(userId, valid);
    return valid;
  } catch {
    return 0;
  }
}

export function revokeAllOtherUserSessions(userId: number, cutoffMs: number) {
  userMinIatCache.set(userId, cutoffMs);
  db.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(`session_cutoff_${userId}`, String(cutoffMs));
}

export function createSessionToken(user: AuthUser, issuedAtMs = Date.now()): string {
  const payload: TokenPayload = {
    uid: user.id,
    role: user.role,
    jti: crypto.randomBytes(16).toString('hex'),
    iat: issuedAtMs,
    exp: issuedAtMs + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.uid || !payload.jti || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    if (revokedTokens.has(payload.jti)) {
      return null;
    }
    const minIat = getUserMinIat(payload.uid);
    if (minIat > 0 && (!payload.iat || payload.iat < minIat)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function revokeSessionToken(jti: string) {
  revokedTokens.add(jti);
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  const user = db
    .prepare('SELECT id, full_name, username, email, role, is_active, is_demo, avatar_initials FROM users WHERE id = ?')
    .get(payload.uid) as AuthUser | undefined;

  if (!user) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }

  if (!user.is_active) {
    res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
    return;
  }

  req.user = user;
  req.tokenJti = payload.jti;
  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: `Access denied. Required role: ${allowedRoles.join(' or ')}.` });
      return;
    }
    next();
  };
}

// Sliding-window rate limiter per IP + route bucket
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}

export function logAudit(params: {
  actorId?: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string | number;
  details?: string;
  ipAddress?: string;
}) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.actorId ?? null,
      params.actorEmail,
      params.actorRole,
      params.action,
      params.targetType,
      params.targetId !== undefined ? String(params.targetId) : '',
      params.details || '',
      params.ipAddress || ''
    );
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
