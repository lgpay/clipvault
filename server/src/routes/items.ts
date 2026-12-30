import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { db, type ItemRow, type ShareRow } from '../db.js';
import { requireAuth } from '../auth.js';
import { generateImageThumbnail, isPreviewableImage, parseDeviceLabel } from '../media.js';
import { resolveThumbPath, resolveUploadPath, safeRmDir, safeUnlink } from '../cleanup.js';
import { broadcastEvent } from '../sse.js';
import { streamFileWithRange } from '../files.js';

function computeExpiresAt(ttlHours: number | null | undefined, fallbackHours: number): number | null {
  const hours = ttlHours === undefined || ttlHours === null ? fallbackHours : Number(ttlHours);
  if (!Number.isFinite(hours) || hours <= 0) return null;
  return Date.now() + Math.round(hours * 3600 * 1000);
}

export function formatItemResponse(item: ItemRow, share?: ShareRow | null) {
  const now = Date.now();
  let activeShare: {
    code: string;
    hasPassword: boolean;
    maxViews: number | null;
    viewCount: number;
    expiresAt: number | null;
  } | null = null;

  if (share) {
    const expired = share.expires_at !== null && share.expires_at <= now;
    const exhausted = share.max_views !== null && share.view_count >= share.max_views;
    if (!expired && !exhausted) {
      activeShare = {
        code: share.code,
        hasPassword: Boolean(share.password_hash),
        maxViews: share.max_views,
        viewCount: share.view_count,
        expiresAt: share.expires_at,
      };
    }
  }

  return {
    id: item.id,
    type: item.type,
    title: item.title,
    content: item.content,
    fileName: item.file_name,
    mimeType: item.mime_type,
    fileSize: item.file_size,
    width: item.width,
    height: item.height,
    hasThumb: Boolean(item.thumb_path),
    isPinned: Boolean(item.is_pinned),
    sourceDevice: item.source_device,
    expiresAt: item.expires_at,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    share: activeShare,
  };
}

export function getItemWithShare(itemId: string, userId: number) {
  const item = db
    .prepare('SELECT * FROM items WHERE id = ? AND user_id = ?')
    .get(itemId, userId) as ItemRow | undefined;
  if (!item) return null;
  const share = db
    .prepare('SELECT * FROM shares WHERE item_id = ?')
    .get(itemId) as ShareRow | undefined;
  return formatItemResponse(item, share);
}

async function finalizeStoredFile(params: {
  userId: number;
  destRelName: string;
  destAbsPath: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  title: string;
  ttlHours: number | null | undefined;
  isPinned: boolean;
  sourceDevice: string;
}) {
  const id = crypto.randomUUID();
  const isImage = isPreviewableImage(params.mimeType);
  let thumbRelPath: string | null = null;
  let width: number | null = null;
  let height: number | null = null;

  if (isImage) {
    const thumbFile = `${id}.webp`;
    const thumbAbs = path.join(config.thumbsDir, thumbFile);
    const thumbRes = await generateImageThumbnail(params.destAbsPath, thumbAbs);
    if (thumbRes.ok) {
      thumbRelPath = thumbFile;
      width = thumbRes.width ?? null;
      height = thumbRes.height ?? null;
    }
  }

  const now = Date.now();
  const expiresAt = computeExpiresAt(params.ttlHours, config.defaultTtlHours);

  db.prepare(
    `INSERT INTO items
     (id, user_id, type, title, content, file_name, file_path, thumb_path, mime_type, file_size, width, height, is_pinned, source_device, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    params.userId,
    isImage ? 'image' : 'file',
    params.title,
    params.fileName,
    params.destRelName,
    thumbRelPath,
    params.mimeType,
    params.fileSize,
    width,
    height,
    params.isPinned ? 1 : 0,
    params.sourceDevice,
    expiresAt,
    now,
    now,
  );

  const formatted = getItemWithShare(id, params.userId)!;
  broadcastEvent(params.userId, 'item_created', formatted);
  return formatted;
}

function registerPrefixedItemRoutes(app: FastifyInstance, prefix: string): void {
  // List & search items
  app.get<{
    Querystring: {
      type?: string;
      q?: string;
      sort?: string;
      limit?: string;
      offset?: string;
    };
  }>(`${prefix}/items`, { preHandler: requireAuth }, async (req) => {
    const userId = req.authUser!.id;
    const now = Date.now();
    const type = (req.query.type || 'all').toLowerCase();
    const q = (req.query.q || '').trim();
    const sort = (req.query.sort || 'newest').toLowerCase();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || '100')));
    const offset = Math.max(0, Number(req.query.offset || '0'));

    const where: string[] = [
      'i.user_id = ?',
      '(i.is_pinned = 1 OR i.expires_at IS NULL OR i.expires_at > ?)',
    ];
    const params: (string | number)[] = [userId, now];

    if (type === 'text' || type === 'image' || type === 'file') {
      where.push('i.type = ?');
      params.push(type);
    } else if (type === 'shared') {
      where.push(
        's.code IS NOT NULL AND (s.expires_at IS NULL OR s.expires_at > ?) AND (s.max_views IS NULL OR s.view_count < s.max_views)',
      );
      params.push(now);
    }

    if (q) {
      where.push('(i.content LIKE ? OR i.file_name LIKE ? OR i.title LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    let orderBy = 'i.is_pinned DESC, i.created_at DESC';
    if (sort === 'oldest') orderBy = 'i.is_pinned DESC, i.created_at ASC';
    else if (sort === 'largest') orderBy = 'i.file_size DESC, i.created_at DESC';

    const whereSql = where.join(' AND ');

    const rows = db
      .prepare(
        `SELECT i.*,
                s.code as s_code, s.password_hash as s_password_hash,
                s.max_views as s_max_views, s.view_count as s_view_count,
                s.expires_at as s_expires_at, s.created_at as s_created_at
         FROM items i
         LEFT JOIN shares s ON s.item_id = i.id
         WHERE ${whereSql}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset) as unknown as Array<
      ItemRow & {
        s_code: string | null;
        s_password_hash: string | null;
        s_max_views: number | null;
        s_view_count: number | null;
        s_expires_at: number | null;
        s_created_at: number | null;
      }
    >;

    const countRow = db
      .prepare(
        `SELECT COUNT(*) as total
         FROM items i
         LEFT JOIN shares s ON s.item_id = i.id
         WHERE ${whereSql}`,
      )
      .get(...params) as { total: number };

    const items = rows.map((r) => {
      const share: ShareRow | null = r.s_code
        ? {
            code: r.s_code,
            item_id: r.id,
            user_id: r.user_id,
            password_hash: r.s_password_hash,
            max_views: r.s_max_views,
            view_count: r.s_view_count ?? 0,
            expires_at: r.s_expires_at,
            created_at: r.s_created_at ?? 0,
          }
        : null;
      return formatItemResponse(r, share);
    });

    return { items, total: countRow.total };
  });

  // Latest item (convenient for Shortcuts / curl)
  app.get(`${prefix}/items/latest`, { preHandler: requireAuth }, async (req, reply) => {
    const now = Date.now();
    const row = db
      .prepare(
        `SELECT * FROM items
         WHERE user_id = ? AND (is_pinned = 1 OR expires_at IS NULL OR expires_at > ?)
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get(req.authUser!.id, now) as ItemRow | undefined;

    if (!row) {
      return reply.code(404).send({ error: '暂无剪贴板内容' });
    }
    const share = db.prepare('SELECT * FROM shares WHERE item_id = ?').get(row.id) as
      | ShareRow
      | undefined;
    return { item: formatItemResponse(row, share) };
  });

  // Create text item
  app.post<{
    Body: { content?: string; title?: string; ttlHours?: number | null; pinned?: boolean };
  }>(`${prefix}/items/text`, { preHandler: requireAuth }, async (req, reply) => {
    const content = req.body?.content ?? '';
    if (!content.trim()) {
      return reply.code(400).send({ error: '文本内容不能为空' });
    }
    const title = (req.body?.title || '').trim();
    const id = crypto.randomUUID();
    const now = Date.now();
    const expiresAt = computeExpiresAt(req.body?.ttlHours, config.defaultTtlHours);
    const byteSize = Buffer.byteLength(content, 'utf8');
    const sourceDevice = parseDeviceLabel(
      req.headers['user-agent'],
      req.authUser!.authType === 'api_key',
    );

    db.prepare(
      `INSERT INTO items
       (id, user_id, type, title, content, file_name, file_path, thumb_path, mime_type, file_size, is_pinned, source_device, expires_at, created_at, updated_at)
       VALUES (?, ?, 'text', ?, ?, NULL, NULL, NULL, 'text/plain; charset=utf-8', ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.authUser!.id,
      title,
      content,
      byteSize,
      req.body?.pinned ? 1 : 0,
      sourceDevice,
      expiresAt,
      now,
      now,
    );

    const formatted = getItemWithShare(id, req.authUser!.id)!;
    broadcastEvent(req.authUser!.id, 'item_created', formatted);
    return { item: formatted };
  });

  // Direct multipart upload (images, small/medium files, or API uploads)
  app.post(`${prefix}/items/upload`, { preHandler: requireAuth }, async (req, reply) => {
    const parts = req.parts({
      limits: {
        fileSize: config.maxFileSizeBytes,
        files: 1,
      },
    });

    let ttlHours: number | undefined;
    let isPinned = false;
    let title = '';
    let savedFile: {
      destRelName: string;
      destAbsPath: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
    } | null = null;

    try {
      for await (const part of parts) {
        if (part.type === 'file') {
          const origName = part.filename || 'untitled';
          const ext = path.extname(origName).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
          const destRelName = `${crypto.randomUUID()}${ext}`;
          const destAbsPath = path.join(config.uploadsDir, destRelName);

          await pipeline(part.file, fs.createWriteStream(destAbsPath));

          if (part.file.truncated) {
            safeUnlink(destAbsPath);
            return reply
              .code(413)
              .send({ error: `文件大小超过上限 (${config.maxFileSizeMb} MB)` });
          }

          const stat = fs.statSync(destAbsPath);
          savedFile = {
            destRelName,
            destAbsPath,
            fileName: origName,
            mimeType: part.mimetype || 'application/octet-stream',
            fileSize: stat.size,
          };
        } else {
          const val = String(part.value ?? '');
          if (part.fieldname === 'ttlHours' && val !== '') {
            ttlHours = Number(val);
          } else if (part.fieldname === 'pinned') {
            isPinned = val === 'true' || val === '1';
          } else if (part.fieldname === 'title') {
            title = val.trim();
          }
        }
      }
    } catch (err) {
      if (savedFile) safeUnlink(savedFile.destAbsPath);
      req.log.error(err);
      return reply.code(400).send({ error: '文件上传失败' });
    }

    if (!savedFile) {
      return reply.code(400).send({ error: '未收到上传文件' });
    }

    const sourceDevice = parseDeviceLabel(
      req.headers['user-agent'],
      req.authUser!.authType === 'api_key',
    );

    const item = await finalizeStoredFile({
      userId: req.authUser!.id,
      ...savedFile,
      title,
      ttlHours,
      isPinned,
      sourceDevice,
    });

    return { item };
  });

  // Chunked upload: Init (for up to 1GB files)
  app.post<{
    Body: {
      fileName?: string;
      mimeType?: string;
      fileSize?: number;
      totalChunks?: number;
      title?: string;
      ttlHours?: number | null;
      pinned?: boolean;
    };
  }>(`${prefix}/uploads/init`, { preHandler: requireAuth }, async (req, reply) => {
    const fileName = (req.body?.fileName || 'untitled').trim() || 'untitled';
    const mimeType = (req.body?.mimeType || 'application/octet-stream').trim();
    const fileSize = Number(req.body?.fileSize || 0);
    const totalChunks = Number(req.body?.totalChunks || 0);

    if (!Number.isFinite(fileSize) || fileSize <= 0) {
      return reply.code(400).send({ error: '无效的文件大小' });
    }
    if (fileSize > config.maxFileSizeBytes) {
      return reply.code(413).send({ error: `文件大小超过上限 (${config.maxFileSizeMb} MB)` });
    }
    if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 2000) {
      return reply.code(400).send({ error: '无效的分片数量' });
    }

    const uploadId = crypto.randomUUID();
    const now = Date.now();
    const expiresAt = now + 24 * 3600 * 1000;
    const sourceDevice = parseDeviceLabel(
      req.headers['user-agent'],
      req.authUser!.authType === 'api_key',
    );

    fs.mkdirSync(path.join(config.chunksDir, uploadId), { recursive: true });

    db.prepare(
      `INSERT INTO upload_sessions
       (id, user_id, file_name, mime_type, file_size, total_chunks, title, ttl_hours, is_pinned, source_device, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      uploadId,
      req.authUser!.id,
      fileName,
      mimeType,
      fileSize,
      totalChunks,
      (req.body?.title || '').trim(),
      req.body?.ttlHours === undefined ? null : req.body.ttlHours,
      req.body?.pinned ? 1 : 0,
      sourceDevice,
      now,
      expiresAt,
    );

    return {
      uploadId,
      chunkSize: config.chunkSizeBytes,
    };
  });

  // Chunked upload: Receive one chunk (application/octet-stream)
  app.put<{ Params: { uploadId: string; index: string } }>(
    `${prefix}/uploads/:uploadId/chunk/:index`,
    { preHandler: requireAuth },
    async (req, reply) => {
      const uploadId = path.basename(req.params.uploadId);
      const index = Number(req.params.index);

      const session = db
        .prepare('SELECT * FROM upload_sessions WHERE id = ? AND user_id = ?')
        .get(uploadId, req.authUser!.id) as
        | { id: string; total_chunks: number; expires_at: number }
        | undefined;

      if (!session || session.expires_at <= Date.now()) {
        return reply.code(404).send({ error: '上传会话不存在或已过期' });
      }
      if (!Number.isInteger(index) || index < 0 || index >= session.total_chunks) {
        return reply.code(400).send({ error: '分片索引无效' });
      }

      const chunkDir = path.join(config.chunksDir, uploadId);
      fs.mkdirSync(chunkDir, { recursive: true });
      const chunkPath = path.join(chunkDir, String(index));

      const body = req.body;
      if (Buffer.isBuffer(body)) {
        fs.writeFileSync(chunkPath, body);
      } else {
        return reply.code(400).send({ error: '分片数据格式无效' });
      }

      return { ok: true, index };
    },
  );

  // Chunked upload: Merge chunks
  app.post<{ Params: { uploadId: string } }>(
    `${prefix}/uploads/:uploadId/complete`,
    { preHandler: requireAuth },
    async (req, reply) => {
      const uploadId = path.basename(req.params.uploadId);
      const session = db
        .prepare('SELECT * FROM upload_sessions WHERE id = ? AND user_id = ?')
        .get(uploadId, req.authUser!.id) as
        | {
            id: string;
            user_id: number;
            file_name: string;
            mime_type: string;
            file_size: number;
            total_chunks: number;
            title: string;
            ttl_hours: number | null;
            is_pinned: number;
            source_device: string;
          }
        | undefined;

      if (!session) {
        return reply.code(404).send({ error: '上传会话不存在' });
      }

      const chunkDir = path.join(config.chunksDir, uploadId);
      for (let i = 0; i < session.total_chunks; i++) {
        if (!fs.existsSync(path.join(chunkDir, String(i)))) {
          return reply.code(400).send({ error: `缺少分片 #${i}` });
        }
      }

      const ext = path.extname(session.file_name).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
      const destRelName = `${crypto.randomUUID()}${ext}`;
      const destAbsPath = path.join(config.uploadsDir, destRelName);

      try {
        const writeStream = fs.createWriteStream(destAbsPath);
        for (let i = 0; i < session.total_chunks; i++) {
          const chunkPath = path.join(chunkDir, String(i));
          await new Promise<void>((resolve, reject) => {
            const rs = fs.createReadStream(chunkPath);
            rs.on('error', reject);
            rs.on('end', resolve);
            rs.pipe(writeStream, { end: false });
          });
        }
        await new Promise<void>((resolve, reject) => {
          writeStream.on('error', reject);
          writeStream.on('finish', resolve);
          writeStream.end();
        });

        const stat = fs.statSync(destAbsPath);
        if (stat.size > config.maxFileSizeBytes) {
          safeUnlink(destAbsPath);
          return reply.code(413).send({ error: `文件大小超过上限 (${config.maxFileSizeMb} MB)` });
        }

        const item = await finalizeStoredFile({
          userId: session.user_id,
          destRelName,
          destAbsPath,
          fileName: session.file_name,
          mimeType: session.mime_type,
          fileSize: stat.size,
          title: session.title,
          ttlHours: session.ttl_hours,
          isPinned: Boolean(session.is_pinned),
          sourceDevice: session.source_device,
        });

        db.prepare('DELETE FROM upload_sessions WHERE id = ?').run(uploadId);
        safeRmDir(chunkDir);

        return { item };
      } catch (err) {
        safeUnlink(destAbsPath);
        req.log.error(err);
        return reply.code(500).send({ error: '合并文件分片失败' });
      }
    },
  );

  // Chunked upload: Cancel
  app.delete<{ Params: { uploadId: string } }>(
    `${prefix}/uploads/:uploadId`,
    { preHandler: requireAuth },
    async (req) => {
      const uploadId = path.basename(req.params.uploadId);
      db.prepare('DELETE FROM upload_sessions WHERE id = ? AND user_id = ?').run(
        uploadId,
        req.authUser!.id,
      );
      safeRmDir(path.join(config.chunksDir, uploadId));
      return { ok: true };
    },
  );

  // Edit item (text content, title/note, fileName, pin, ttl)
  app.patch<{
    Params: { id: string };
    Body: {
      content?: string;
      title?: string;
      fileName?: string;
      isPinned?: boolean;
      ttlHours?: number | null;
    };
  }>(`${prefix}/items/:id`, { preHandler: requireAuth }, async (req, reply) => {
    const existing = db
      .prepare('SELECT * FROM items WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.authUser!.id) as ItemRow | undefined;

    if (!existing) {
      return reply.code(404).send({ error: '条目不存在' });
    }

    const updates: string[] = [];
    const values: (string | number | null)[] = [];

    if (req.body?.content !== undefined && existing.type === 'text') {
      if (!req.body.content.trim()) {
        return reply.code(400).send({ error: '文本内容不能为空' });
      }
      updates.push('content = ?', 'file_size = ?');
      values.push(req.body.content, Buffer.byteLength(req.body.content, 'utf8'));
    }

    if (req.body?.title !== undefined) {
      updates.push('title = ?');
      values.push(req.body.title.trim());
    }

    if (req.body?.fileName !== undefined && existing.type !== 'text') {
      const nextName = req.body.fileName.trim();
      if (nextName) {
        updates.push('file_name = ?');
        values.push(nextName);
      }
    }

    if (req.body?.isPinned !== undefined) {
      updates.push('is_pinned = ?');
      values.push(req.body.isPinned ? 1 : 0);
    }

    if (req.body?.ttlHours !== undefined) {
      const nextExp =
        req.body.ttlHours === null || req.body.ttlHours <= 0
          ? null
          : Date.now() + Math.round(req.body.ttlHours * 3600 * 1000);
      updates.push('expires_at = ?');
      values.push(nextExp);
    }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      values.push(Date.now());
      values.push(existing.id, req.authUser!.id);
      db.prepare(`UPDATE items SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`).run(
        ...values,
      );
    }

    const formatted = getItemWithShare(existing.id, req.authUser!.id)!;
    broadcastEvent(req.authUser!.id, 'item_updated', formatted);
    return { item: formatted };
  });

  // Delete single item
  app.delete<{ Params: { id: string } }>(
    `${prefix}/items/:id`,
    { preHandler: requireAuth },
    async (req, reply) => {
      const existing = db
        .prepare('SELECT id, file_path, thumb_path FROM items WHERE id = ? AND user_id = ?')
        .get(req.params.id, req.authUser!.id) as
        | { id: string; file_path: string | null; thumb_path: string | null }
        | undefined;

      if (!existing) {
        return reply.code(404).send({ error: '条目不存在' });
      }

      db.prepare('DELETE FROM items WHERE id = ? AND user_id = ?').run(
        existing.id,
        req.authUser!.id,
      );
      safeUnlink(resolveUploadPath(existing.file_path));
      safeUnlink(resolveThumbPath(existing.thumb_path));
      broadcastEvent(req.authUser!.id, 'item_deleted', { id: existing.id });
      return { ok: true };
    },
  );

  // Batch delete items
  app.post<{ Body: { ids?: string[] } }>(
    `${prefix}/items/batch-delete`,
    { preHandler: requireAuth },
    async (req) => {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
      let deleted = 0;
      const sel = db.prepare('SELECT id, file_path, thumb_path FROM items WHERE id = ? AND user_id = ?');
      const del = db.prepare('DELETE FROM items WHERE id = ? AND user_id = ?');

      for (const id of ids) {
        const row = sel.get(id, req.authUser!.id) as
          | { id: string; file_path: string | null; thumb_path: string | null }
          | undefined;
        if (!row) continue;
        del.run(row.id, req.authUser!.id);
        safeUnlink(resolveUploadPath(row.file_path));
        safeUnlink(resolveThumbPath(row.thumb_path));
        broadcastEvent(req.authUser!.id, 'item_deleted', { id: row.id });
        deleted += 1;
      }

      return { ok: true, deleted };
    },
  );

  // Authenticated file download (with Range support)
  app.get<{ Params: { id: string }; Querystring: { inline?: string } }>(
    `${prefix}/files/:id`,
    { preHandler: requireAuth },
    async (req, reply) => {
      const item = db
        .prepare('SELECT * FROM items WHERE id = ? AND user_id = ?')
        .get(req.params.id, req.authUser!.id) as ItemRow | undefined;

      if (!item || !item.file_path) {
        return reply.code(404).send({ error: '文件不存在' });
      }

      const absPath = resolveUploadPath(item.file_path)!;
      const allowInline = req.query.inline === '1' && item.type === 'image';

      return streamFileWithRange(req, reply, {
        filePath: absPath,
        fileName: item.file_name || item.id,
        mimeType: item.mime_type || 'application/octet-stream',
        inline: allowInline,
        cacheControl: allowInline ? 'private, max-age=86400' : 'private, no-store',
      });
    },
  );

  // Authenticated image thumbnail
  app.get<{ Params: { id: string } }>(
    `${prefix}/files/:id/thumb`,
    { preHandler: requireAuth },
    async (req, reply) => {
      const item = db
        .prepare('SELECT * FROM items WHERE id = ? AND user_id = ?')
        .get(req.params.id, req.authUser!.id) as ItemRow | undefined;

      if (!item) {
        return reply.code(404).send({ error: '图片不存在' });
      }

      const thumbPath = resolveThumbPath(item.thumb_path);
      if (thumbPath && fs.existsSync(thumbPath)) {
        return streamFileWithRange(req, reply, {
          filePath: thumbPath,
          fileName: `${item.id}.webp`,
          mimeType: 'image/webp',
          inline: true,
          cacheControl: 'private, max-age=86400',
        });
      }

      if (item.file_path) {
        const origPath = resolveUploadPath(item.file_path)!;
        return streamFileWithRange(req, reply, {
          filePath: origPath,
          fileName: item.file_name || item.id,
          mimeType: item.mime_type || 'application/octet-stream',
          inline: true,
          cacheControl: 'private, max-age=86400',
        });
      }

      return reply.code(404).send({ error: '缩略图不存在' });
    },
  );

  // Storage & item stats
  app.get(`${prefix}/stats`, { preHandler: requireAuth }, async (req: FastifyRequest) => {
    const userId = req.authUser!.id;
    const now = Date.now();
    const summary = db
      .prepare(
        `SELECT
           COUNT(*) as totalCount,
           COALESCE(SUM(CASE WHEN type = 'text' THEN 1 ELSE 0 END), 0) as textCount,
           COALESCE(SUM(CASE WHEN type = 'image' THEN 1 ELSE 0 END), 0) as imageCount,
           COALESCE(SUM(CASE WHEN type = 'file' THEN 1 ELSE 0 END), 0) as fileCount,
           COALESCE(SUM(file_size), 0) as totalBytes
         FROM items
         WHERE user_id = ? AND (is_pinned = 1 OR expires_at IS NULL OR expires_at > ?)`,
      )
      .get(userId, now) as {
      totalCount: number;
      textCount: number;
      imageCount: number;
      fileCount: number;
      totalBytes: number;
    };

    const shareRow = db
      .prepare(
        `SELECT COUNT(*) as activeShares
         FROM shares
         WHERE user_id = ?
           AND (expires_at IS NULL OR expires_at > ?)
           AND (max_views IS NULL OR view_count < max_views)`,
      )
      .get(userId, now) as { activeShares: number };

    return {
      ...summary,
      activeShares: shareRow.activeShares,
    };
  });
}

export async function registerItemRoutes(app: FastifyInstance): Promise<void> {
  registerPrefixedItemRoutes(app, '/api');
  registerPrefixedItemRoutes(app, '/api/v1');
}
