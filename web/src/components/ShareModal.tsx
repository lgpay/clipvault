import { useEffect, useState, type FormEvent } from 'react';
import { X, Link2, Copy, Lock, Loader2, Check } from 'lucide-react';
import type { ClipboardItemData } from '../types';
import { api, copyTextToClipboard } from '../api';
import { ConfirmDeleteButton } from './ConfirmButton';

interface ShareModalProps {
  item: ClipboardItemData;
  publicBaseUrl: string;
  onClose: () => void;
  onUpdated: (item: ClipboardItemData) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ShareModal({
  item,
  publicBaseUrl,
  onClose,
  onUpdated,
  onNotify,
}: ShareModalProps) {
  const [ttlHours, setTtlHours] = useState<number>(24);
  const [password, setPassword] = useState('');
  const [maxViews, setMaxViews] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const currentShareUrl = item.share
    ? `${publicBaseUrl || window.location.origin}/s/${item.share.code}`
    : '';

  async function handleCreateOrUpdate(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.createShare(item.id, {
        ttlHours: ttlHours === 0 ? null : ttlHours,
        password: password.trim() || undefined,
        maxViews: maxViews.trim() ? Number(maxViews) : null,
      });
      onUpdated(res.item);
      await copyTextToClipboard(res.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      onNotify('分享链接已生成并复制到剪贴板');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '生成分享失败', true);
    } finally {
      setLoading(false);
    }
  }

  async function handleRevoke() {
    setLoading(true);
    try {
      const res = await api.revokeShare(item.id);
      onUpdated(res.item);
      onNotify('已撤销公开分享链接');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '撤销失败', true);
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyExisting() {
    if (!currentShareUrl) return;
    const ok = await copyTextToClipboard(currentShareUrl);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      onNotify('分享链接已复制');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <Link2 className="w-4 h-4 text-sky-500" /> 公开分享链接
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {item.share && (
            <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-sky-800 dark:text-sky-300">当前生效中的链接</span>
                <span className="text-sky-600 dark:text-sky-400">
                  已访问 {item.share.viewCount}
                  {item.share.maxViews ? ` / ${item.share.maxViews}` : ''} 次
                  {item.share.hasPassword ? ' · 有提取码' : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={currentShareUrl}
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 rounded-lg border border-sky-200 dark:border-sky-500/30 text-slate-700 dark:text-slate-200 font-mono"
                />
                <button
                  type="button"
                  onClick={handleCopyExisting}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? '已复制' : '复制'}
                </button>
              </div>
              <div className="flex justify-end">
                <ConfirmDeleteButton onConfirm={handleRevoke} label="确认撤销分享" compact={false} />
              </div>
            </div>
          )}

          <form onSubmit={handleCreateOrUpdate} className="space-y-3.5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {item.share ? '重新配置分享策略（会重置访问计数）' : '配置分享策略'}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                链接有效期
              </label>
              <select
                value={ttlHours}
                onChange={(e) => setTtlHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value={1}>1 小时</option>
                <option value={24}>24 小时</option>
                <option value={168}>7 天</option>
                <option value={720}>30 天</option>
                <option value={0}>永久（直至原条目删除）</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  提取码（可选）
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="留空则免密"
                    maxLength={16}
                    className="w-full pl-8 pr-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  最大访问次数（可选）
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={maxViews}
                  onChange={(e) => setMaxViews(e.target.value)}
                  placeholder="留空不限，填1即焚"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                关闭
              </button>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {item.share ? '更新分享设置' : '生成并复制链接'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
