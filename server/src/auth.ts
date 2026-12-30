import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.js';
import { db } from './db.js';
import { hashToken } from './crypto.js';

export const SESSION_COOKIE = 'clip_session';

export interface AuthUser {
  id: number;
  username: string;
  authType: 'session' | 'api_key';
  sessionId?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

interface RateLimitEntry {
  failures: number;
  lockedUntil: number;
}

const loginAttempts = new Map<string, RateLimitEntry>();

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const entry = loginAttempts.get(ip);
  if (!entry) return { allowed: true };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
    loginAttempts.delete(ip);
  }
  return { allowed: true };
}

export function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip) || { failures: 0, lockedUntil: 0 };
  entry.failures += 1;
  if (entry.failures >= 5) {
    entry.lockedUntil = now + 15 * 60 * 1000;
  }
  loginAttempts.set(ip, entry);
}

export function clearLoginFailures(ip: string): void {
  loginAttempts.delete(ip);
}

export function shouldUseSecureCookie(req: FastifyRequest): boolean {
  if (config.cookieSecure === 'true') return true;
  if (config.cookieSecure === 'false') return false;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '').toLowerCase();
  return proto.includes('https');
}

export function getPublicBaseUrl(req: FastifyRequest): string {
  if (config.publicBaseUrl) return config.publicBaseUrl;
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
  const proto = protoHeader.split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${config.port}`);
  return `${proto}://${host}`;
}

export function authenticateRequest(req: FastifyRequest): AuthUser | null {
  // 1. Check Bearer API Key
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const rawKey = authHeader.slice(7).trim();
    if (rawKey) {
      const keyHash = hashToken(rawKey);
      const row = db
        .prepare(
          `SELECT k.id as key_id, u.id as user_id, u.username
           FROM api_keys k
           JOIN users u ON u.id = k.user_id
           WHERE k.key_hash = ?`,
        )
        .get(keyHash) as { key_id: string; user_id: number; username: string } | undefined;
      if (row) {
        db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(Date.now(), row.key_id);
        return { id: row.user_id, username: row.username, authType: 'api_key' };
      }
      return null;
    }
  }

  // 2. Check Session Cookie
  const cookieToken = req.cookies?.[SESSION_COOKIE];
  if (!cookieToken) return null;
  const tokenHash = hashToken(cookieToken);
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT s.id as session_id, s.expires_at, u.id as user_id, u.username
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as
    | { session_id: string; expires_at: number; user_id: number; username: string }
    | undefined;

  if (!row || row.expires_at <= now) {
    return null;
  }

  return {
    id: row.user_id,
    username: row.username,
    authType: 'session',
    sessionId: row.session_id,
  };
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const user = authenticateRequest(req);
  if (!user) {
    reply.code(401).send({ error: 'Unauthorized' });
    return;
  }
  req.authUser = user;
}
