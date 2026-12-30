import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clipboard,
  Layers,
  FolderKanban,
  Settings,
  LogOut,
  Wifi,
  WifiOff,
  UploadCloud,
  Loader2,
  Sun,
  Moon,
  Monitor,
  CheckCircle2,
  AlertCircle,
  ClipboardPaste,
  Image as ImageIcon,
  Paperclip,
} from 'lucide-react';
import type { ClipboardItemData, ServerConfig, StatsData, UploadTask } from './types';
import { api, uploadFileSmart } from './api';
import { LoginView } from './components/LoginView';
import { Composer } from './components/Composer';
import { StreamView } from './components/StreamView';
import { ManagerView } from './components/ManagerView';
import { EditModal } from './components/EditModal';
import { ShareModal } from './components/ShareModal';
import { LightboxModal } from './components/LightboxModal';
import { SettingsModal } from './components/SettingsModal';
import { PublicShareView } from './components/PublicShareView';

type ThemeMode = 'system' | 'light' | 'dark';

function getShareCodeFromPath(): string | null {
  const match = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]+)$/);
  return match ? match[1] : null;
}

export default function App() {
  const shareCode = getShareCodeFromPath();
  if (shareCode) {
    return <PublicShareView code={shareCode} />;
  }
  return <MainApp />;
}

function MainApp() {
  const [theme, setTheme] = useState<ThemeMode>(
    () => (localStorage.getItem('pcc_theme') as ThemeMode) || 'system',
  );
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<{ id: number; username: string } | null>(null);
  const [serverConfig, setServerConfig] = useState<ServerConfig>({
    maxFileSizeMb: 1024,
    maxFileSizeBytes: 1024 * 1024 * 1024,
    chunkSizeBytes: 5 * 1024 * 1024,
    defaultTtlHours: 168,
    publicBaseUrl: window.location.origin,
  });

  const [viewMode, setViewMode] = useState<'stream' | 'manager'>('stream');
  const [items, setItems] = useState<ClipboardItemData[]>([]);
  const [stats, setStats] = useState<StatsData | null>(null);
  const [category, setCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sort, setSort] = useState<string>('newest');
  const [ttlHours, setTtlHours] = useState<number>(168);
  const [autoSendPaste, setAutoSendPaste] = useState<boolean>(true);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [editingItem, setEditingItem] = useState<ClipboardItemData | null>(null);
  const [sharingItem, setSharingItem] = useState<ClipboardItemData | null>(null);
  const [previewItem, setPreviewItem] = useState<ClipboardItemData | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean; id: number } | null>(null);

  const dragCounterRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync theme to documentElement
  useEffect(() => {
    localStorage.setItem('pcc_theme', theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  const cycleTheme = () => {
    setTheme((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'));
  };

  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const checkAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const me = await api.me();
      if (me) {
        setUser(me.user);
        setServerConfig(me.config);
        setTtlHours(me.config.defaultTtlHours);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const refreshItemsAndStats = useCallback(async () => {
    if (!user) return;
    try {
      const [itemsRes, statsRes] = await Promise.all([
        api.listItems({
          type: category,
          q: searchQuery,
          sort: viewMode === 'manager' ? sort : 'newest',
          limit: 150,
        }),
        api.getStats(),
      ]);
      setItems(itemsRes.items);
      setStats(statsRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : '加载列表失败', true);
    }
  }, [user, viewMode, category, searchQuery, sort, notify]);

  useEffect(() => {
    refreshItemsAndStats();
  }, [refreshItemsAndStats]);

  // Handle PWA Web Share Target params
  useEffect(() => {
    if (!user) return;
    const sp = new URLSearchParams(window.location.search);
    const sharedText = [sp.get('share_title'), sp.get('share_text'), sp.get('share_url')]
      .filter(Boolean)
      .join('\n')
      .trim();
    if (sharedText) {
      window.history.replaceState({}, '', '/');
      api
        .createText({ content: sharedText, ttlHours })
        .then(() => {
          notify('已接收系统分享内容');
          refreshItemsAndStats();
        })
        .catch(() => {});
    }
  }, [user, ttlHours, notify, refreshItemsAndStats]);

  // SSE real-time sync
  useEffect(() => {
    if (!user) return;
    const es = new EventSource('/api/events');
    es.addEventListener('connected', () => setSseConnected(true));
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    const handleChange = () => {
      refreshItemsAndStats();
    };
    es.addEventListener('item_created', handleChange);
    es.addEventListener('item_updated', handleChange);
    es.addEventListener('item_deleted', handleChange);

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [user, refreshItemsAndStats]);

  // Global keyboard shortcut: '/' to focus search, 'Escape' to clear search
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingItem || sharingItem || settingsOpen || previewItem) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchQuery('');
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, editingItem, sharingItem, settingsOpen, previewItem]);

  const handleSubmitText = useCallback(
    async (content: string, pinned: boolean) => {
      try {
        await api.createText({ content, ttlHours, pinned });
        notify('文本已同步到云端');
        refreshItemsAndStats();
      } catch (err) {
        notify(err instanceof Error ? err.message : '发送失败', true);
        throw err;
      }
    },
    [ttlHours, notify, refreshItemsAndStats],
  );

  const handleUploadFiles = useCallback(
    (files: File[], pinned: boolean) => {
      for (const file of files) {
        if (file.size > serverConfig.maxFileSizeBytes) {
          notify(`${file.name} 超过上限 (${serverConfig.maxFileSizeMb} MB)`, true);
          continue;
        }
        const taskId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const controller = new AbortController();

        const newTask: UploadTask = {
          id: taskId,
          fileName: file.name,
          fileSize: file.size,
          loaded: 0,
          progress: 0,
          speedBps: 0,
          status: 'uploading',
          abort: () => controller.abort(),
        };

        setUploads((prev) => [newTask, ...prev]);

        uploadFileSmart({
          file,
          chunkSizeBytes: serverConfig.chunkSizeBytes,
          ttlHours,
          pinned,
          signal: controller.signal,
          onProgress: (loaded, speedBps, phase) => {
            const pct = file.size > 0 ? Math.min(100, Math.round((loaded / file.size) * 100)) : 100;
            setUploads((prev) =>
              prev.map((t) =>
                t.id === taskId ? { ...t, loaded, progress: pct, speedBps, status: phase } : t,
              ),
            );
          },
        })
          .then(() => {
            setUploads((prev) => prev.filter((t) => t.id !== taskId));
            notify(`已上传：${file.name}`);
            refreshItemsAndStats();
          })
          .catch((err) => {
            if (err instanceof DOMException && err.name === 'AbortError') {
              setUploads((prev) => prev.filter((t) => t.id !== taskId));
              notify(`已取消上传：${file.name}`);
            } else {
              const msg = err instanceof Error ? err.message : '上传失败';
              setUploads((prev) =>
                prev.map((t) => (t.id === taskId ? { ...t, status: 'error', error: msg } : t)),
              );
              notify(msg, true);
              setTimeout(() => {
                setUploads((prev) => prev.filter((t) => t.id !== taskId));
              }, 5000);
            }
          });
      }
    },
    [serverConfig, ttlHours, notify, refreshItemsAndStats],
  );

  const handleReadClipboard = useCallback(async () => {
    try {
      if (navigator.clipboard?.read) {
        const clipItems = await navigator.clipboard.read();
        const files: File[] = [];
        for (const ci of clipItems) {
          const imgType = ci.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await ci.getType(imgType);
            const ext = imgType.split('/')[1] || 'png';
            files.push(new File([blob], `clipboard-${Date.now()}.${ext}`, { type: imgType }));
          }
        }
        if (files.length > 0) {
          handleUploadFiles(files, false);
          return;
        }
      }
      if (navigator.clipboard?.readText) {
        const clipText = await navigator.clipboard.readText();
        if (clipText.trim()) {
          await handleSubmitText(clipText, false);
          return;
        }
      }
      notify('剪贴板为空或浏览器未授予读取权限', true);
    } catch {
      notify('无法读取剪贴板，请直接使用 Ctrl+V 粘贴', true);
    }
  }, [handleUploadFiles, handleSubmitText, notify]);

  // Global Ctrl+V paste handler
  useEffect(() => {
    if (!user) return;
    const onPaste = (e: ClipboardEvent) => {
      if (editingItem || sharingItem || settingsOpen) return;
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      const dt = e.clipboardData;
      if (!dt) return;

      const pastedFiles: File[] = [];
      for (const item of Array.from(dt.items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }

      if (pastedFiles.length > 0) {
        e.preventDefault();
        handleUploadFiles(pastedFiles, false);
        return;
      }

      if (!isInputFocused && autoSendPaste) {
        const text = dt.getData('text/plain');
        if (text && text.trim()) {
          e.preventDefault();
          handleSubmitText(text, false).catch(() => {});
        }
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [user, editingItem, sharingItem, settingsOpen, autoSendPaste, handleUploadFiles, handleSubmitText]);

  // Global drag & drop overlay
  useEffect(() => {
    if (!user) return;
    const onDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        dragCounterRef.current += 1;
        setIsDragging(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDragLeave = () => {
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) setIsDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsDragging(false);
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length > 0) {
        handleUploadFiles(files, false);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [user, handleUploadFiles]);

  async function handleTogglePin(item: ClipboardItemData) {
    try {
      await api.updateItem(item.id, { isPinned: !item.isPinned });
      notify(item.isPinned ? '已取消置顶' : '已置顶（永不过期）');
      refreshItemsAndStats();
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败', true);
    }
  }

  async function handleSaveEdit(
    id: string,
    body: {
      content?: string;
      title?: string;
      fileName?: string;
      isPinned?: boolean;
      ttlHours?: number | null;
    },
  ) {
    await api.updateItem(id, body);
    notify('已保存修改');
    refreshItemsAndStats();
  }

  async function handleDelete(item: ClipboardItemData) {
    await api.deleteItem(item.id);
    notify('已删除');
    refreshItemsAndStats();
  }

  async function handleBatchDelete(ids: string[]) {
    const res = await api.batchDelete(ids);
    notify(`已批量删除 ${res.deleted} 条记录`);
    refreshItemsAndStats();
  }

  async function handleLogout() {
    await api.logout();
    setUser(null);
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!user) {
    return <LoginView onSuccess={checkAuth} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-24 sm:pb-12 transition-colors duration-200">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shadow-blue-600/25">
              <Clipboard className="w-4 h-4" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                ClipVault
              </div>
              <div className="text-[10px] text-slate-400 flex items-center gap-1">
                {sseConnected ? (
                  <>
                    <Wifi className="w-2.5 h-2.5 text-emerald-500" /> 实时同步
                  </>
                ) : (
                  <>
                    <WifiOff className="w-2.5 h-2.5 text-amber-500" /> 重连中...
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Dual View Switcher */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700/70">
            <button
              type="button"
              onClick={() => setViewMode('stream')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                viewMode === 'stream'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>流式</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('manager')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                viewMode === 'manager'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              <span>分类管理</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={cycleTheme}
              className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              title={`切换主题（当前：${theme === 'system' ? '跟随系统' : theme === 'dark' ? '深色' : '浅色'}）`}
            >
              {theme === 'light' ? (
                <Sun className="w-4 h-4" />
              ) : theme === 'dark' ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Monitor className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              title="设置与 API Key"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 transition cursor-pointer"
              title="退出登录"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 pt-5 space-y-5">
        <Composer
          ttlHours={ttlHours}
          onChangeTtl={setTtlHours}
          autoSendPaste={autoSendPaste}
          onToggleAutoSend={setAutoSendPaste}
          maxFileSizeMb={serverConfig.maxFileSizeMb}
          uploads={uploads}
          textareaRef={composerRef}
          imageInputRef={imageInputRef}
          fileInputRef={fileInputRef}
          onSubmitText={handleSubmitText}
          onUploadFiles={handleUploadFiles}
          onReadClipboard={handleReadClipboard}
        />

        {viewMode === 'stream' ? (
          <StreamView
            items={items}
            stats={stats}
            activeCategory={category}
            onChangeCategory={setCategory}
            searchQuery={searchQuery}
            onChangeSearch={setSearchQuery}
            searchInputRef={searchInputRef}
            onTogglePin={handleTogglePin}
            onEdit={setEditingItem}
            onShare={setSharingItem}
            onDelete={handleDelete}
            onPreviewImage={setPreviewItem}
            onNotify={notify}
          />
        ) : (
          <ManagerView
            items={items}
            stats={stats}
            activeCategory={category}
            onChangeCategory={setCategory}
            searchQuery={searchQuery}
            onChangeSearch={setSearchQuery}
            searchInputRef={searchInputRef}
            sort={sort}
            onChangeSort={setSort}
            onTogglePin={handleTogglePin}
            onEdit={setEditingItem}
            onShare={setSharingItem}
            onDelete={handleDelete}
            onBatchDelete={handleBatchDelete}
            onPreviewImage={setPreviewItem}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Bottom Quick Action Bar */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 px-3 py-2 flex items-center justify-around">
        <button
          type="button"
          onClick={handleReadClipboard}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 active:scale-95 transition"
        >
          <ClipboardPaste className="w-5 h-5" />
          <span>一键粘贴</span>
        </button>
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 active:scale-95 transition"
        >
          <ImageIcon className="w-5 h-5" />
          <span>传图片</span>
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 active:scale-95 transition"
        >
          <Paperclip className="w-5 h-5" />
          <span>传文件</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setViewMode((v) => (v === 'stream' ? 'manager' : 'stream'));
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 active:scale-95 transition"
        >
          {viewMode === 'stream' ? (
            <>
              <FolderKanban className="w-5 h-5" />
              <span>分类列表</span>
            </>
          ) : (
            <>
              <Layers className="w-5 h-5" />
              <span>流式视图</span>
            </>
          )}
        </button>
      </nav>

      {/* Global Drag & Drop Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-blue-600/15 dark:bg-blue-500/20 backdrop-blur-xs border-4 border-dashed border-blue-500 m-3 rounded-3xl flex flex-col items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-slate-900 px-8 py-6 rounded-2xl shadow-2xl text-center border border-slate-200 dark:border-slate-700">
            <UploadCloud className="w-10 h-10 text-blue-600 dark:text-blue-400 mx-auto mb-2" />
            <div className="text-base font-bold text-slate-800 dark:text-white">松开鼠标立即上传</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              支持图片与任意文件（单文件上限 {serverConfig.maxFileSizeMb} MB，自动分片）
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {editingItem && (
        <EditModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSave={handleSaveEdit}
        />
      )}

      {sharingItem && (
        <ShareModal
          item={sharingItem}
          publicBaseUrl={serverConfig.publicBaseUrl}
          onClose={() => setSharingItem(null)}
          onUpdated={(updated) => {
            setSharingItem(updated);
            refreshItemsAndStats();
          }}
          onNotify={notify}
        />
      )}

      {previewItem && (
        <LightboxModal
          src={`/api/files/${previewItem.id}?inline=1`}
          downloadUrl={`/api/files/${previewItem.id}`}
          fileName={previewItem.fileName || 'image'}
          fileSize={previewItem.fileSize}
          dimensions={
            previewItem.width && previewItem.height
              ? `${previewItem.width} × ${previewItem.height}`
              : undefined
          }
          onClose={() => setPreviewItem(null)}
          onNotify={notify}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          config={serverConfig}
          stats={stats}
          onClose={() => setSettingsOpen(false)}
          onNotify={notify}
        />
      )}

      {/* Upgraded Toast */}
      {toast && (
        <div
          key={toast.id}
          className={`fixed bottom-20 sm:bottom-6 left-1/2 z-50 px-4 py-2.5 rounded-full text-xs font-medium shadow-xl flex items-center gap-2 animate-toast ${
            toast.isError
              ? 'bg-red-600 text-white'
              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
          }`}
        >
          {toast.isError ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
