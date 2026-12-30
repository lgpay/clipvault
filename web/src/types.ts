export interface ShareInfo {
  code: string;
  hasPassword: boolean;
  maxViews: number | null;
  viewCount: number;
  expiresAt: number | null;
}

export interface ClipboardItemData {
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
  isPinned: boolean;
  sourceDevice: string;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  share: ShareInfo | null;
}

export interface ServerConfig {
  maxFileSizeMb: number;
  maxFileSizeBytes: number;
  chunkSizeBytes: number;
  defaultTtlHours: number;
  publicBaseUrl: string;
}

export interface StatsData {
  totalCount: number;
  textCount: number;
  imageCount: number;
  fileCount: number;
  totalBytes: number;
  activeShares: number;
}

export interface ApiKeyInfo {
  id: string;
  name: string;
  key_prefix: string;
  last_used_at: number | null;
  created_at: number;
}

export interface UploadTask {
  id: string;
  fileName: string;
  fileSize: number;
  loaded: number;
  progress: number;
  speedBps: number;
  status: 'uploading' | 'merging' | 'error' | 'cancelled';
  error?: string;
  abort: () => void;
}
