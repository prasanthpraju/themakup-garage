import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db';

export const SESSION_COOKIE_NAME = 'mg_session';
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

// Brute-force protection: max 8 failed attempts per 15-minute window per IP+username
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 8;

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const loginAttempts = new Map<string, RateLimitEntry>();

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export interface AuthenticatedSession {
  userId: number;
  username: string;
  displayName: string;
}

declare global {
  namespace Express {
    interface Request {
      authSession?: AuthenticatedSession;
    }
  }
}

export function isEnvAuthConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

export function getEnvUsername(): string {
  return (process.env.ADMIN_USERNAME && process.env.ADMIN_USERNAME.trim()) || 'admin';
}

export function hasAnyDbUser(): boolean {
  const row = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  return row.count > 0;
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 12);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/* ---------------- LOGIN RATE LIMITING ---------------- */

function getLoginRateKey(req: Request, username: string): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return `${ip}:${username.trim().toLowerCase()}`;
}

export function checkLoginRateLimit(
  req: Request,
  username: string,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  // Periodic pruning so the map stays tiny
  if (loginAttempts.size > 500) {
    for (const [k, v] of loginAttempts.entries()) {
      if (v.resetAt <= now) loginAttempts.delete(k);
    }
  }

  const key = getLoginRateKey(req, username);
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordLoginFailure(req: Request, username: string) {
  const now = Date.now();
  const key = getLoginRateKey(req, username);
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(req: Request, username: string) {
  loginAttempts.delete(getLoginRateKey(req, username));
}

/* ---------------- SESSION MANAGEMENT ---------------- */

/**
 * Create a cryptographically secure session token.
 * Only the SHA-256 hash (`token_hash`) is persisted in SQLite.
 */
export function createSession(userId: number, username: string, displayName: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();

  // Remove expired sessions
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());

  db.prepare(`
    INSERT INTO sessions (token, token_hash, user_id, username, display_name, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(tokenHash, tokenHash, userId, username, displayName, expiresAt);

  return rawToken;
}

/**
 * Verify a raw session token against the hashed record in SQLite.
 */
export function verifySession(rawToken: string | undefined): AuthenticatedSession | null {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 32) return null;

  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT token_hash, user_id, username, display_name, expires_at
       FROM sessions
       WHERE token_hash = ?`,
    )
    .get(tokenHash) as
    | {
        token_hash: string;
        user_id: number;
        username: string;
        display_name: string;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
  };
}

export const getSessionByToken = verifySession;

export function getCurrentUser(req: Request): AuthenticatedSession | null {
  if (req.authSession) return req.authSession;
  return verifySession(extractTokenFromRequest(req));
}

export function destroySession(rawToken: string | undefined) {
  if (!rawToken || typeof rawToken !== 'string') return;
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export const deleteSession = destroySession;

export function extractTokenFromRequest(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
  if (cookies && cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return undefined;
}

export function setSessionCookie(res: Response, token: string) {
  const expires = new Date(Date.now() + SESSION_DURATION_MS);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Expires=${expires.toUTCString()}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

export function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

/**
 * Cross-site request forgery protection for cookie-authenticated mutating requests.
 * Accepts matching Origin host or explicit X-Requested-With header (Bearer requests skip cookie check).
 */
export function verifySameOriginOrHeader(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }

  if (req.headers.authorization?.startsWith('Bearer ')) {
    return next();
  }

  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'XMLHttpRequest' || requestedWith === 'fetch') {
    return next();
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        return next();
      }
    } catch {
      // Invalid origin falls through to 403
    }
  }

  res.status(403).json({ error: 'Cross-origin request rejected.' });
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractTokenFromRequest(req);
  const session = verifySession(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  req.authSession = session;
  next();
}
