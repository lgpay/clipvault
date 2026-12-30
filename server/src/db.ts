import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { hashPassword } from './crypto.js';

fs.mkdirSync(config.uploadsDir, { recursive: true });
fs.mkdirSync(config.thumbsDir, { recursive: true });
fs.mkdirSync(config.chunksDir, { recursive: true });

export const db = new DatabaseSync(config.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    device_label TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    last_used_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('text', 'image', 'file')),
    title TEXT NOT NULL DEFAULT '',
    content TEXT,
    file_name TEXT,
    file_path TEXT,
    thumb_path TEXT,
    mime_type TEXT,
    file_size INTEGER NOT NULL DEFAULT 0,
    width INTEGER,
    height INTEGER,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    source_device TEXT NOT NULL DEFAULT '',
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_items_user_created ON items(user_id, is_pinned DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_items_type ON items(user_id, type);
  CREATE INDEX IF NOT EXISTS idx_items_expires ON items(expires_at);

  CREATE TABLE IF NOT EXISTS shares (
    code TEXT PRIMARY KEY,
    item_id TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    password_hash TEXT,
    max_views INTEGER,
    view_count INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_shares_item ON shares(item_id);

  CREATE TABLE IF NOT EXISTS upload_sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    total_chunks INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    ttl_hours REAL,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    source_device TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

export function ensureAdminUser(): void {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (row.cnt === 0) {
    const now = Date.now();
    db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)').run(
      config.adminUser,
      hashPassword(config.adminPass),
      now,
    );
    if (config.isDefaultAdminPass) {
      console.warn(
        `[Security] Initialized default admin account "${config.adminUser}" with default password. Please set ADMIN_PASS or change it in Settings.`,
      );
    } else {
      console.log(`[Init] Initialized admin account "${config.adminUser}".`);
    }
  }
}

export interface ItemRow {
  id: string;
  user_id: number;
  type: 'text' | 'image' | 'file';
  title: string;
  content: string | null;
  file_name: string | null;
  file_path: string | null;
  thumb_path: string | null;
  mime_type: string | null;
  file_size: number;
  width: number | null;
  height: number | null;
  is_pinned: number;
  source_device: string;
  expires_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface ShareRow {
  code: string;
  item_id: string;
  user_id: number;
  password_hash: string | null;
  max_views: number | null;
  view_count: number;
  expires_at: number | null;
  created_at: number;
}
