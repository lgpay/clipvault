import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Send,
  Image as ImageIcon,
  Paperclip,
  Pin,
  Clock,
  ClipboardPaste,
  X,
  Loader2,
  Zap,
  Eraser,
} from 'lucide-react';
import type { UploadTask } from '../types';
import { formatBytes } from '../api';

interface ComposerProps {
  ttlHours: number;
  onChangeTtl: (ttl: number) => void;
  autoSendPaste: boolean;
  onToggleAutoSend: (v: boolean) => void;
  maxFileSizeMb: number;
  uploads: UploadTask[];
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  imageInputRef: RefObject<HTMLInputElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onSubmitText: (content: string, pinned: boolean) => Promise<void>;
  onUploadFiles: (files: File[], pinned: boolean) => void;
  onReadClipboard: () => void;
}

const TTL_OPTIONS = [
  { label: '24 小时', value: 24 },
  { label: '7 天', value: 168 },
  { label: '30 天', value: 720 },
  { label: '永久', value: 0 },
];

export function Composer({
  ttlHours,
  onChangeTtl,
  autoSendPaste,
  onToggleAutoSend,
  maxFileSizeMb,
  uploads,
  textareaRef,
  imageInputRef,
  fileInputRef,
  onSubmitText,
  onUploadFiles,
  onReadClipboard,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [pinned, setPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [focused, setFocused] = useState(false);
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const activeRef = textareaRef || internalRef;

  // Auto-resize textarea height cleanly
  useEffect(() => {
    const el = activeRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(240, Math.max(68, el.scrollHeight))}px`;
  }, [text, activeRef]);

  async function handleSend() {
    if (!text.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmitText(text, pinned);
      setText('');
      setPinned(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl border transition-all duration-200 p-3.5 sm:p-4 ${
        focused
          ? 'border-blue-400/90 dark:border-blue-500/70 shadow-md shadow-blue-500/5 ring-2 ring-blue-500/10'
          : 'border-slate-200/90 dark:border-slate-800 shadow-xs'
      }`}
    >
      <div className="relative">
        <textarea
          ref={activeRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={2}
          placeholder="输入文本、按 Ctrl+V 粘贴截图/文本，或将最大 1GB 文件拖入窗口..."
          className="w-full resize-none text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-transparent outline-none leading-relaxed pr-7"
        />
        {text.length > 0 && (
          <button
            type="button"
            onClick={() => setText('')}
            className="absolute top-0 right-0 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-lg transition cursor-pointer"
            title="清空输入"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 mt-1 border-t border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files || []);
              if (list.length) onUploadFiles(list, pinned);
              e.target.value = '';
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files || []);
              if (list.length) onUploadFiles(list, pinned);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition cursor-pointer"
            title="上传图片"
          >
            <ImageIcon className="w-4 h-4" />
            <span>图片</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition cursor-pointer"
            title={`上传文件（上限 ${maxFileSizeMb}MB）`}
          >
            <Paperclip className="w-4 h-4" />
            <span>文件</span>
          </button>

          <button
            type="button"
            onClick={onReadClipboard}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition cursor-pointer"
            title="从系统剪贴板读取"
          >
            <ClipboardPaste className="w-4 h-4" />
            <span className="hidden sm:inline">读取剪贴板</span>
          </button>

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 hidden sm:block" />

          <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={ttlHours}
              onChange={(e) => onChangeTtl(Number(e.target.value))}
              className="bg-transparent outline-none text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {TTL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} className="dark:bg-slate-800">
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
              pinned
                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
            title="置顶后永不过期"
          >
            <Pin className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">置顶</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleAutoSend(!autoSendPaste)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
              autoSendPaste
                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30'
                : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
            title="开启后在页面按 Ctrl+V 将直接发送"
          >
            <Zap className="w-3.5 h-3.5" />
            <span className="hidden md:inline">粘贴直发</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 ml-auto">
          {text.length > 0 && (
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              {text.length} 字 · Ctrl+Enter
            </span>
          )}
          <button
            type="button"
            onClick={handleSend}
            disabled={!text.trim() || submitting}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-medium shadow-sm shadow-blue-600/20 transition disabled:opacity-40 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            发送
          </button>
        </div>
      </div>

      {uploads.length > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          {uploads.map((task) => (
            <div
              key={task.id}
              className="flex items-center gap-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {task.fileName}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                    {task.status === 'merging'
                      ? '合并分片中...'
                      : task.status === 'error'
                        ? task.error || '上传失败'
                        : `${task.progress}% · ${formatBytes(task.speedBps)}/s`}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mt-1.5">
                  <div
                    className={`h-full transition-all duration-150 ${
                      task.status === 'error'
                        ? 'bg-red-500'
                        : task.status === 'merging'
                          ? 'bg-emerald-500 animate-pulse'
                          : 'bg-blue-600'
                    }`}
                    style={{ width: `${task.progress}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={task.abort}
                className="p-1 text-slate-400 hover:text-red-500 rounded-lg transition cursor-pointer"
                title="取消上传"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
