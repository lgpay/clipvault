import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { db, type ItemRow, type ShareRow } from '../db.js';
import {
  hashPassword,
  randomShareCode,
  signShareAccessToken,
  verifyPassword,
  verifyShareAccessToken,
} from '../crypto.js';
import { getPublicBaseUrl, requireAuth } from '../auth.js';
import { getItemWithShare } from './items.js';
import { broadcastEvent } from '../sse.js';
import { resolveThumbPath, resolveUploadPath } from '../cleanup.js';
import { streamFileWithRange } from '../files.js';

function loadValidShare(code: string): { share: ShareRow; item: ItemRow } | null {
  const share = db.prepare('SELECT * FROM shares WHERE code = ?').get(code) as ShareRow | undefined;
  if (!share) return null;
  const now = Date.now();
  if (share.expires_at !== null && share.expires_at <= now) return null;
  if (share.max_views !== null && share.view_count >= share.max_views) return null;

  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(share.item_id) as
    | ItemRow
    | undefined;
  if (!item) return null;
  if (!item.is_pinned && item.expires_at !== null && item.expires_at <= now) return null;

  return { share, item };
}

function registerShareManageRoutes(app: FastifyInstance, prefix: string): void {
  app.post<{
    Params: { id: string };
    Body: { ttlHours?: number | null; password?: string; maxViews?: number | null };
  }>(`${prefix}/items/:id/share`, { preHandler: requireAuth }, async (req, reply) => {
    const item = db
      .prepare('SELECT id FROM items WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.authUser!.id) as { id: string } | undefined;

    if (!item) {
      return reply.code(404).send({ error: '条目不存在' });
    }

    const existing = db
      .prepare('SELECT * FROM shares WHERE item_id = ?')
      .get(item.id) as ShareRow | undefined;

    const code = existing?.code || randomShareCode(8);
    const now = Date.now();
    const ttlHours = req.body?.ttlHours;
    const expiresAt =
      ttlHours === null || ttlHours === undefined || ttlHours <= 0
        ? null
        : now + Math.round(Number(ttlHours) * 3600 * 1000);

    const rawPassword = (req.body?.password || '').trim();
    const passwordHash = rawPassword ? hashPassword(rawPassword) : null;
    const maxViews =
      req.body?.maxViews !== undefined && req.body?.maxViews !== null && Number(req.body.maxViews) > 0
        ? Math.floor(Number(req.body.maxViews))
        : null;

    if (existing) {
      db.prepare(
        `UPDATE shares
         SET password_hash = ?, max_views = ?, view_count = 0, expires_at = ?
         WHERE item_id = ?`,
      ).run(passwordHash, maxViews, expiresAt, item.id);
    } else {
      db.prepare(
        `INSERT INTO shares (code, item_id, user_id, password_hash, max_views, view_count, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(code, item.id, req.authUser!.id, passwordHash, maxViews, expiresAt, now);
    }

    const updatedItem = getItemWithShare(item.id, req.authUser!.id)!;
    broadcastEvent(req.authUser!.id, 'item_updated', updatedItem);

    return {
      share: updatedItem.share,
      url: `${getPublicBaseUrl(req)}/s/${code}`,
      item: updatedItem,
    };
  });

  app.delete<{ Params: { id: string } }>(
    `${prefix}/items/:id/share`,
    { preHandler: requireAuth },
    async (req, reply) => {
      const item = db
        .prepare('SELECT id FROM items WHERE id = ? AND user_id = ?')
        .get(req.params.id, req.authUser!.id) as { id: string } | undefined;

      if (!item) {
        return reply.code(404).send({ error: '条目不存在' });
      }

      db.prepare('DELETE FROM shares WHERE item_id = ? AND user_id = ?').run(
        item.id,
        req.authUser!.id,
      );

      const updatedItem = getItemWithShare(item.id, req.authUser!.id)!;
      broadcastEvent(req.authUser!.id, 'item_updated', updatedItem);
      return { ok: true, item: updatedItem };
    },
  );
}

export async function registerShareRoutes(app: FastifyInstance): Promise<void> {
  registerShareManageRoutes(app, '/api');
  registerShareManageRoutes(app, '/api/v1');

  // Public guest view
  app.get<{ Params: { code: string }; Querystring: { token?: string } }>(
    '/api/public/share/:code',
    async (req, reply) => {
      const found = loadValidShare(req.params.code);
      if (!found) {
        return reply.code(404).send({ error: '分享链接不存在、已过期或已达到访问上限' });
      }
      const { share, item } = found;

      if (share.password_hash) {
        const token =
          req.query.token || String(req.headers['x-share-token'] || '');
        if (!token || !verifyShareAccessToken(share.code, token)) {
          return {
            requiresPassword: true,
            code: share.code,
            type: item.type,
            expiresAt: share.expires_at,
          };
        }
      }

      db.prepare('UPDATE shares SET view_count = view_count + 1 WHERE code = ?').run(share.code);

      return {
        requiresPassword: false,
        code: share.code,
        expiresAt: share.expires_at,
        maxViews: share.max_views,
        viewCount: share.view_count + 1,
        item: {
          id: item.id,
          type: item.type,
          title: item.title,
          content: item.type === 'text' ? item.content : null,
          fileName: item.file_name,
          mimeType: item.mime_type,
          fileSize: item.file_size,
          width: item.width,
          height: item.height,
          hasThumb: Boolean(item.thumb_path),
          createdAt: item.created_at,
        },
      };
    },
  );

  app.post<{ Params: { code: string }; Body: { password?: string } }>(
    '/api/public/share/:code/verify',
    async (req, reply) => {
      const found = loadValidShare(req.params.code);
      if (!found) {
        return reply.code(404).send({ error: '分享链接不存在或已失效' });
      }
      const { share } = found;
      if (!share.password_hash) {
        const token = signShareAccessToken(share.code, Date.now() + 2 * 3600 * 1000);
        return { token };
      }

      const password = (req.body?.password || '').trim();
      if (!verifyPassword(password, share.password_hash)) {
        return reply.code(401).send({ error: '提取码不正确' });
      }

      const token = signShareAccessToken(share.code, Date.now() + 2 * 3600 * 1000);
      return { token };
    },
  );

  app.get<{ Params: { code: string }; Querystring: { token?: string; inline?: string } }>(
    '/api/public/share/:code/file',
    async (req, reply) => {
      const found = loadValidShare(req.params.code);
      if (!found || !found.item.file_path) {
        return reply.code(404).send({ error: '文件不存在或分享已失效' });
      }
      const { share, item } = found;
      if (share.password_hash) {
        const token = req.query.token || String(req.headers['x-share-token'] || '');
        if (!token || !verifyShareAccessToken(share.code, token)) {
          return reply.code(401).send({ error: '需要提取码验证' });
        }
      }

      const absPath = resolveUploadPath(item.file_path)!;
      const allowInline = req.query.inline === '1' && item.type === 'image';

      return streamFileWithRange(req, reply, {
        filePath: absPath,
        fileName: item.file_name || item.id,
        mimeType: item.mime_type || 'application/octet-stream',
        inline: allowInline,
        cacheControl: 'no-store',
      });
    },
  );

  app.get<{ Params: { code: string }; Querystring: { token?: string } }>(
    '/api/public/share/:code/thumb',
    async (req, reply) => {
      const found = loadValidShare(req.params.code);
      if (!found) {
        return reply.code(404).send({ error: '分享已失效' });
      }
      const { share, item } = found;
      if (share.password_hash) {
        const token = req.query.token || String(req.headers['x-share-token'] || '');
        if (!token || !verifyShareAccessToken(share.code, token)) {
          return reply.code(401).send({ error: '需要提取码验证' });
        }
      }

      const thumbPath = resolveThumbPath(item.thumb_path);
      if (thumbPath && fs.existsSync(thumbPath)) {
        return streamFileWithRange(req, reply, {
          filePath: thumbPath,
          fileName: `${item.id}.webp`,
          mimeType: 'image/webp',
          inline: true,
          cacheControl: 'no-store',
        });
      }

      if (item.file_path) {
        return streamFileWithRange(req, reply, {
          filePath: resolveUploadPath(item.file_path)!,
          fileName: item.file_name || item.id,
          mimeType: item.mime_type || 'application/octet-stream',
          inline: true,
          cacheControl: 'no-store',
        });
      }

      return reply.code(404).send({ error: '缩略图不存在' });
    },
  );
}
