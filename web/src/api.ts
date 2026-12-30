import type { ApiKeyInfo, ClipboardItemData, ServerConfig, StatsData } from './types';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export const api = {
  async login(username: string, password: string, remember: boolean) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, remember }),
    });
    return parseJson<{ user: { id: number; username: string } }>(res);
  },

  async logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
  },

  async me() {
    const res = await fetch('/api/auth/me');
    if (res.status === 401) return null;
    return parseJson<{ user: { id: number; username: string }; config: ServerConfig }>(res);
  },

  async changePassword(currentPassword: string, newPassword: string) {
    const res = await fetch('/api/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    return parseJson<{ ok: boolean }>(res);
  },

  async listKeys() {
    const res = await fetch('/api/auth/keys');
    return parseJson<{ keys: ApiKeyInfo[] }>(res);
  },

  async createKey(name: string) {
    const res = await fetch('/api/auth/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    return parseJson<{ key: ApiKeyInfo; secret: string }>(res);
  },

  async deleteKey(id: string) {
    const res = await fetch(`/api/auth/keys/${id}`, { method: 'DELETE' });
    return parseJson<{ ok: boolean }>(res);
  },

  async listItems(params: { type?: string; q?: string; sort?: string; limit?: number }) {
    const sp = new URLSearchParams();
    if (params.type) sp.set('type', params.type);
    if (params.q) sp.set('q', params.q);
    if (params.sort) sp.set('sort', params.sort);
    if (params.limit) sp.set('limit', String(params.limit));
    const res = await fetch(`/api/items?${sp.toString()}`);
    return parseJson<{ items: ClipboardItemData[]; total: number }>(res);
  },

  async createText(body: { content: string; title?: string; ttlHours?: number | null; pinned?: boolean }) {
    const res = await fetch('/api/items/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return parseJson<{ item: ClipboardItemData }>(res);
  },

  async updateItem(
    id: string,
    body: {
      content?: string;
      title?: string;
      fileName?: string;
      isPinned?: boolean;
      ttlHours?: number | null;
    },
  ) {
    const res = await fetch(`/api/items/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return parseJson<{ item: ClipboardItemData }>(res);
  },

  async deleteItem(id: string) {
    const res = await fetch(`/api/items/${id}`, { method: 'DELETE' });
    return parseJson<{ ok: boolean }>(res);
  },

  async batchDelete(ids: string[]) {
    const res = await fetch('/api/items/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    return parseJson<{ ok: boolean; deleted: number }>(res);
  },

  async createShare(
    id: string,
    body: { ttlHours?: number | null; password?: string; maxViews?: number | null },
  ) {
    const res = await fetch(`/api/items/${id}/share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return parseJson<{ url: string; item: ClipboardItemData }>(res);
  },

  async revokeShare(id: string) {
    const res = await fetch(`/api/items/${id}/share`, { method: 'DELETE' });
    return parseJson<{ ok: boolean; item: ClipboardItemData }>(res);
  },

  async getStats() {
    const res = await fetch('/api/stats');
    return parseJson<StatsData>(res);
  },

  async getPublicShare(code: string, token?: string) {
    const sp = token ? `?token=${encodeURIComponent(token)}` : '';
    const res = await fetch(`/api/public/share/${encodeURIComponent(code)}${sp}`);
    return parseJson<{
      requiresPassword: boolean;
      code: string;
      type?: 'text' | 'image' | 'file';
      expiresAt: number | null;
      maxViews?: number | null;
      viewCount?: number;
      item?: {
        id: string;
        type: 'text' | 'image' | 'file';
        title: string;
        content: string | null;
        fileName: string | null;
        mimeType: string | null;
        fileSize: number;
        width: number | null;
        height: number | null;
        hasThumb: boolean;
        createdAt: number;
      };
    }>(res);
  },

  async verifyPublicShare(code: string, password: string) {
    const res = await fetch(`/api/public/share/${encodeURIComponent(code)}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    return parseJson<{ token: string }>(res);
  },
};

export async function uploadFileSmart(options: {
  file: File;
  chunkSizeBytes: number;
  ttlHours: number;
  pinned: boolean;
  signal: AbortSignal;
  onProgress: (loaded: number, speedBps: number, phase: 'uploading' | 'merging') => void;
}): Promise<ClipboardItemData> {
  const { file, chunkSizeBytes, ttlHours, pinned, signal, onProgress } = options;
  const startTime = Date.now();

  // Direct multipart upload for small files <= chunkSizeBytes
  if (file.size <= chunkSizeBytes) {
    return new Promise<ClipboardItemData>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const fd = new FormData();
      fd.append('ttlHours', String(ttlHours));
      fd.append('pinned', pinned ? '1' : '0');
      fd.append('file', file, file.name);

      const onAbort = () => xhr.abort();
      signal.addEventListener('abort', onAbort, { once: true });

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
          onProgress(e.loaded, e.loaded / elapsedSec, 'uploading');
        }
      };

      xhr.onload = () => {
        signal.removeEventListener('abort', onAbort);
        try {
          const json = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(json.item);
          } else {
            reject(new Error(json.error || `上传失败 (${xhr.status})`));
          }
        } catch {
          reject(new Error(`上传失败 (${xhr.status})`));
        }
      };

      xhr.onerror = () => {
        signal.removeEventListener('abort', onAbort);
        reject(new Error('网络错误，上传失败'));
      };
      xhr.onabort = () => {
        signal.removeEventListener('abort', onAbort);
        reject(new DOMException('Aborted', 'AbortError'));
      };

      xhr.open('POST', '/api/items/upload');
      xhr.send(fd);
    });
  }

  // Chunked upload for large files (up to 1GB)
  const totalChunks = Math.ceil(file.size / chunkSizeBytes);
  const initRes = await fetch('/api/uploads/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      fileSize: file.size,
      totalChunks,
      ttlHours,
      pinned,
    }),
  });
  const initData = await parseJson<{ uploadId: string; chunkSize: number }>(initRes);
  const { uploadId } = initData;

  let uploadedBytes = 0;

  try {
    for (let i = 0; i < totalChunks; i++) {
      if (signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const start = i * chunkSizeBytes;
      const end = Math.min(file.size, start + chunkSizeBytes);
      const blob = file.slice(start, end);

      const chunkRes = await fetch(`/api/uploads/${uploadId}/chunk/${i}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: blob,
        signal,
      });
      await parseJson<{ ok: boolean }>(chunkRes);

      uploadedBytes += blob.size;
      const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
      onProgress(uploadedBytes, uploadedBytes / elapsedSec, 'uploading');
    }

    onProgress(file.size, file.size / Math.max(0.1, (Date.now() - startTime) / 1000), 'merging');
    const completeRes = await fetch(`/api/uploads/${uploadId}/complete`, {
      method: 'POST',
      signal,
    });
    const completeData = await parseJson<{ item: ClipboardItemData }>(completeRes);
    return completeData.item;
  } catch (err) {
    fetch(`/api/uploads/${uploadId}`, { method: 'DELETE' }).catch(() => {});
    throw err;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function copyImageUrlToClipboard(url: string): Promise<boolean> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    return false;
  }
  const res = await fetch(url);
  if (!res.ok) return false;
  const blob = await res.blob();

  let pngBlob = blob;
  if (blob.type !== 'image/png') {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(bitmap, 0, 0);
    pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
    });
  }

  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
  return true;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(val >= 100 ? 0 : val >= 10 ? 1 : 2)} ${units[i]}`;
}

export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return '刚刚';
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`;
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatExpiry(expiresAt: number | null, isPinned: boolean): string {
  if (isPinned) return '已置顶 · 永久';
  if (!expiresAt) return '永久保存';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return '即将清理';
  if (diff < 3600_000) return `${Math.ceil(diff / 60_000)} 分钟后过期`;
  if (diff < 86400_000) return `${Math.ceil(diff / 3600_000)} 小时后过期`;
  return `${Math.ceil(diff / 86400_000)} 天后过期`;
}
