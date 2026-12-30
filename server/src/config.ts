import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');

fs.mkdirSync(dataDir, { recursive: true });

function loadOrCreateSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const secretPath = path.join(dataDir, '.secret');
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 16) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

const maxFileSizeMb = Math.max(1, Number(process.env.MAX_FILE_SIZE_MB || '1024'));
const chunkSizeMb = Math.max(1, Math.min(50, Number(process.env.CHUNK_SIZE_MB || '5')));
const defaultTtlHours = Math.max(0, Number(process.env.DEFAULT_TTL_HOURS ?? '168'));

export const config = {
  port: Number(process.env.PORT || '8080'),
  host: process.env.HOST || '0.0.0.0',
  dataDir,
  uploadsDir: path.join(dataDir, 'uploads'),
  thumbsDir: path.join(dataDir, 'thumbs'),
  chunksDir: path.join(dataDir, 'chunks'),
  dbPath: path.join(dataDir, 'clipboard.db'),
  adminUser: process.env.ADMIN_USER || 'admin',
  adminPass: process.env.ADMIN_PASS || 'admin123',
  isDefaultAdminPass: !process.env.ADMIN_PASS,
  sessionSecret: loadOrCreateSecret(),
  maxFileSizeMb,
  maxFileSizeBytes: maxFileSizeMb * 1024 * 1024,
  chunkSizeBytes: chunkSizeMb * 1024 * 1024,
  defaultTtlHours,
  cookieSecure: (process.env.COOKIE_SECURE || 'auto').toLowerCase() as 'auto' | 'true' | 'false',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
};
