import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { db } from '../db.js';
import { hashPassword, hashToken, randomToken, verifyPassword } from '../crypto.js';
import {
  SESSION_COOKIE,
  checkLoginRateLimit,
  clearLoginFailures,
  getPublicBaseUrl,
  recordLoginFailure,
  requireAuth,
  shouldUseSecureCookie,
} from '../auth.js';
import { parseDeviceLabel } from '../media.js';

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post<{
    Body: { username?: string; password?: string; remember?: boolean };
  }>('/api/auth/login', async (req, reply) => {
    const ip = req.ip;
    const rate = checkLoginRateLimit(ip);
    if (!rate.allowed) {
      return reply.code(429).send({
        error: `登录尝试过多，请在 ${rate.retryAfterSec} 秒后再试`,
      });
    }

    const username = (req.body?.username || '').trim();
    const password = req.body?.password || '';
    const remember = req.body?.remember !== false;

    const user = db
      .prepare('SELECT id, username, password_hash FROM users WHERE username = ?')
      .get(username) as { id: number; username: string; password_hash: string } | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      recordLoginFailure(ip);
      return reply.code(401).send({ error: '用户名或密码错误' });
    }

    clearLoginFailures(ip);
    const rawToken = randomToken(32);
    const tokenHash = hashToken(rawToken);
    const now = Date.now();
    const maxAgeSec = remember ? 30 * 24 * 3600 : 24 * 3600;
    const expiresAt = now + maxAgeSec * 1000;
    const sessionId = crypto.randomUUID();
    const deviceLabel = parseDeviceLabel(req.headers['user-agent']);

    db.prepare(
      'INSERT INTO sessions (id, user_id, token_hash, device_label, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(sessionId, user.id, tokenHash, deviceLabel, expiresAt, now);

    reply.setCookie(SESSION_COOKIE, rawToken, {
      httpOnly: true,
      secure: shouldUseSecureCookie(req),
      sameSite: 'lax',
      path: '/',
      maxAge: maxAgeSec,
    });

    return {
      user: { id: user.id, username: user.username },
    };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const cookieToken = req.cookies?.[SESSION_COOKIE];
    if (cookieToken) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(cookieToken));
    }
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: requireAuth }, async (req) => {
    return {
      user: {
        id: req.authUser!.id,
        username: req.authUser!.username,
      },
      config: {
        maxFileSizeMb: config.maxFileSizeMb,
        maxFileSizeBytes: config.maxFileSizeBytes,
        chunkSizeBytes: config.chunkSizeBytes,
        defaultTtlHours: config.defaultTtlHours,
        publicBaseUrl: getPublicBaseUrl(req),
      },
    };
  });

  app.post<{
    Body: { currentPassword?: string; newPassword?: string };
  }>('/api/auth/password', { preHandler: requireAuth }, async (req, reply) => {
    const currentPassword = req.body?.currentPassword || '';
    const newPassword = req.body?.newPassword || '';

    if (newPassword.length < 6) {
      return reply.code(400).send({ error: '新密码长度至少为 6 位' });
    }

    const user = db
      .prepare('SELECT id, password_hash FROM users WHERE id = ?')
      .get(req.authUser!.id) as { id: number; password_hash: string } | undefined;

    if (!user || !verifyPassword(currentPassword, user.password_hash)) {
      return reply.code(400).send({ error: '当前密码不正确' });
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      user.id,
    );

    // Revoke all other sessions
    if (req.authUser!.sessionId) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(
        user.id,
        req.authUser!.sessionId,
      );
    } else {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    }

    return { ok: true };
  });

  // Personal API Keys
  app.get('/api/auth/keys', { preHandler: requireAuth }, async (req) => {
    const keys = db
      .prepare(
        `SELECT id, name, key_prefix, last_used_at, created_at
         FROM api_keys
         WHERE user_id = ?
         ORDER BY created_at DESC`,
      )
      .all(req.authUser!.id);
    return { keys };
  });

  app.post<{ Body: { name?: string } }>(
    '/api/auth/keys',
    { preHandler: requireAuth },
    async (req, reply) => {
      const name = (req.body?.name || '').trim();
      if (!name) {
        return reply.code(400).send({ error: '请填写 API Key 名称' });
      }
      const id = crypto.randomUUID();
      const rawKey = `pcc_${randomToken(28)}`;
      const keyPrefix = rawKey.slice(0, 10);
      const keyHash = hashToken(rawKey);
      const now = Date.now();

      db.prepare(
        `INSERT INTO api_keys (id, user_id, name, key_prefix, key_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(id, req.authUser!.id, name, keyPrefix, keyHash, now);

      return {
        key: {
          id,
          name,
          key_prefix: keyPrefix,
          created_at: now,
          last_used_at: null,
        },
        secret: rawKey,
      };
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/api/auth/keys/:id',
    { preHandler: requireAuth },
    async (req) => {
      db.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').run(
        req.params.id,
        req.authUser!.id,
      );
      return { ok: true };
    },
  );
}
