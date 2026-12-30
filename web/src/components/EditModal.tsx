import { useEffect, useState, type FormEvent } from 'react';
import { X, Loader2 } from 'lucide-react';
import type { ClipboardItemData } from '../types';

interface EditModalProps {
  item: ClipboardItemData;
  onClose: () => void;
  onSave: (
    id: string,
    body: {
      content?: string;
      title?: string;
      fileName?: string;
      isPinned?: boolean;
      ttlHours?: number | null;
    },
  ) => Promise<void>;
}

export function EditModal({ item, onClose, onSave }: EditModalProps) {
  const [content, setContent] = useState(item.content || '');
  const [title, setTitle] = useState(item.title || '');
  const [fileName, setFileName] = useState(item.fileName || '');
  const [isPinned, setIsPinned] = useState(item.isPinned);
  const [ttlOption, setTtlOption] = useState<string>('keep');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: {
        content?: string;
        title?: string;
        fileName?: string;
        isPinned?: boolean;
        ttlHours?: number | null;
      } = {
        title,
        isPinned,
      };
      if (item.type === 'text') {
        payload.content = content;
      } else {
        payload.fileName = fileName;
      }
      if (ttlOption !== 'keep') {
        payload.ttlHours = ttlOption === '0' ? null : Number(ttlOption);
      }
      await onSave(item.id, payload);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {item.type === 'text' ? '编辑文本内容' : '编辑文件信息'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {item.type !== 'text' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                文件名
              </label>
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              标题 / 备注（可选）
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="便于搜索和分类识别"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none"
            />
          </div>

          {item.type === 'text' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                文本内容
              </label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                required
                rows={8}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none font-mono leading-relaxed"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                调整有效期
              </label>
              <select
                value={ttlOption}
                onChange={(e) => setTtlOption(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="keep">保持当前设置</option>
                <option value="24">从现在起 24 小时</option>
                <option value="168">从现在起 7 天</option>
                <option value="720">从现在起 30 天</option>
                <option value="0">永久保存</option>
              </select>
            </div>

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                置顶该条目（永不过期）
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              保存修改
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
