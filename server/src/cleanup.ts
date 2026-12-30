import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { db } from './db.js';
import { broadcastEvent } from './sse.js';

export function safeUnlink(filePath: string | null | undefined): void {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup errors
  }
}

export function safeRmDir(dirPath: string): void {
  try {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch {
    // ignore cleanup errors
  }
}

export function resolveUploadPath(relPath: string | null | undefined): string | null {
  if (!relPath) return null;
  const base = path.basename(relPath);
  return path.join(config.uploadsDir, base);
}

export function resolveThumbPath(relPath: string | null | undefined): string | null {
  if (!relPath) return null;
  const base = path.basename(relPath);
  return path.join(config.thumbsDir, base);
}

export function runCleanup(): void {
  const now = Date.now();

  // 1. Delete expired non-pinned items
  const expiredItems = db
    .prepare(
      'SELECT id, user_id, file_path, thumb_path FROM items WHERE is_pinned = 0 AND expires_at IS NOT NULL AND expires_at <= ?',
    )
    .all(now) as Array<{
    id: string;
    user_id: number;
    file_path: string | null;
    thumb_path: string | null;
  }>;

  if (expiredItems.length > 0) {
    const delStmt = db.prepare('DELETE FROM items WHERE id = ?');
    for (const item of expiredItems) {
      delStmt.run(item.id);
      safeUnlink(resolveUploadPath(item.file_path));
      safeUnlink(resolveThumbPath(item.thumb_path));
      broadcastEvent(item.user_id, 'item_deleted', { id: item.id });
    }
  }

  // 2. Delete expired shares
  db.prepare('DELETE FROM shares WHERE expires_at IS NOT NULL AND expires_at <= ?').run(now);

  // 3. Delete expired sessions
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);

  // 4. Delete stale upload sessions and chunk folders
  const expiredUploads = db
    .prepare('SELECT id FROM upload_sessions WHERE expires_at <= ?')
    .all(now) as Array<{ id: string }>;

  if (expiredUploads.length > 0) {
    const delUpload = db.prepare('DELETE FROM upload_sessions WHERE id = ?');
    for (const up of expiredUploads) {
      delUpload.run(up.id);
      safeRmDir(path.join(config.chunksDir, path.basename(up.id)));
    }
  }
}

export function startCleanupScheduler(): void {
  runCleanup();
  setInterval(runCleanup, 10 * 60 * 1000).unref();
}
