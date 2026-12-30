import { useState, type RefObject } from 'react';
import {
  Search,
  Download,
  Copy,
  Share2,
  Pencil,
  Pin,
  FileText,
  Image as ImageIcon,
  Link2,
  HardDrive,
  X,
} from 'lucide-react';
import type { ClipboardItemData, StatsData } from '../types';
import {
  copyTextToClipboard,
  formatBytes,
  formatExpiry,
  formatRelativeTime,
} from '../api';
import { FileTypeIcon } from './FileTypeIcon';
import { ConfirmDeleteButton } from './ConfirmButton';

interface ManagerViewProps {
  items: ClipboardItemData[];
  stats: StatsData | null;
  activeCategory: string;
  onChangeCategory: (cat: string) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  sort: string;
  onChangeSort: (s: string) => void;
  onTogglePin: (item: ClipboardItemData) => void;
  onEdit: (item: ClipboardItemData) => void;
  onShare: (item: ClipboardItemData) => void;
  onDelete: (item: ClipboardItemData) => void;
  onBatchDelete: (ids: string[]) => Promise<void>;
  onPreviewImage: (item: ClipboardItemData) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const CATEGORIES = [
  { id: 'all', label: '全部' },
  { id: 'file', label: '文件' },
  { id: 'image', label: '图片' },
  { id: 'text', label: '文本' },
  { id: 'shared', label: '已分享' },
];

export function ManagerView({
  items,
  stats,
  activeCategory,
  onChangeCategory,
  searchQuery,
  onChangeSearch,
  searchInputRef,
  sort,
  onChangeSort,
  onTogglePin,
  onEdit,
  onShare,
  onDelete,
  onBatchDelete,
  onPreviewImage,
  onNotify,
}: ManagerViewProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id));

  function toggleAll() {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((i) => i.id)));
    }
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBatchDelete() {
    if (selected.size === 0) return;
    await onBatchDelete(Array.from(selected));
    setSelected(new Set());
  }

  return (
    <div className="space-y-4">
      {/* Storage Summary Strip */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <HardDrive className="w-3.5 h-3.5 text-blue-500" /> 已用空间
            </div>
            <div className="text-base font-bold text-slate-800 dark:text-slate-100 mt-0.5 tabular-nums">
              {formatBytes(stats.totalBytes)}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">文件 / 图片</div>
            <div className="text-base font-bold text-slate-800 dark:text-slate-100 mt-0.5 tabular-nums">
              {stats.fileCount} / {stats.imageCount}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">文本条目</div>
            <div className="text-base font-bold text-slate-800 dark:text-slate-100 mt-0.5 tabular-nums">
              {stats.textCount}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">生效中分享</div>
            <div className="text-base font-bold text-sky-600 dark:text-sky-400 mt-0.5 tabular-nums">
              {stats.activeShares}
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onChangeCategory(cat.id);
                  setSelected(new Set());
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  activeCategory === cat.id
                    ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="搜索文件名、文本或备注..."
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onChangeSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={sort}
              onChange={(e) => onChangeSort(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
            >
              <option value="newest">最新优先</option>
              <option value="oldest">最早优先</option>
              <option value="largest">体积最大</option>
            </select>
          </div>
        </div>

        {selected.size > 0 && (
          <div className="flex items-center justify-between bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 rounded-xl px-3 py-2 text-xs">
            <span className="text-blue-800 dark:text-blue-200 font-medium">
              已选择 {selected.size} 项
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="text-xs text-slate-500 dark:text-slate-300 hover:underline cursor-pointer"
              >
                取消选择
              </button>
              <ConfirmDeleteButton
                onConfirm={handleBatchDelete}
                label={`确认删除 ${selected.size} 项`}
                compact={false}
              />
            </div>
          </div>
        )}
      </div>

      {/* Categorized Table / List */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                </th>
                <th className="py-2.5 px-2">内容 / 文件名</th>
                <th className="py-2.5 px-2 hidden sm:table-cell w-24">大小</th>
                <th className="py-2.5 px-2 hidden md:table-cell w-32">更新时间</th>
                <th className="py-2.5 px-2 hidden lg:table-cell w-32">留存状态</th>
                <th className="py-2.5 pl-2 pr-4 text-right w-44">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    当前分类下暂无匹配记录
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition ${
                      selected.has(item.id) ? 'bg-blue-50/40 dark:bg-blue-500/10' : ''
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2">
                      <input
                        type="checkbox"
                        checked={selected.has(item.id)}
                        onChange={() => toggleOne(item.id)}
                        className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                      />
                    </td>
                    <td className="py-3 px-2 max-w-[240px] sm:max-w-md">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.type === 'image' ? (
                          <button
                            type="button"
                            onClick={() => onPreviewImage(item)}
                            className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 cursor-zoom-in"
                          >
                            <img
                              src={`/api/files/${item.id}/thumb`}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ) : item.type === 'text' ? (
                          <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                            <FileText className="w-4 h-4" />
                          </div>
                        ) : (
                          <FileTypeIcon
                            fileName={item.fileName}
                            mimeType={item.mimeType}
                            size="sm"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5">
                            {item.isPinned && <Pin className="w-3 h-3 text-amber-500 shrink-0" />}
                            {item.share && <Link2 className="w-3 h-3 text-sky-500 shrink-0" />}
                            <span className="truncate">
                              {item.type === 'text'
                                ? item.title || item.content?.split('\n')[0] || '文本'
                                : item.fileName || '未命名文件'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                            {item.type === 'text'
                              ? item.content?.slice(0, 60)
                              : item.title || item.mimeType || ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-slate-600 dark:text-slate-300 hidden sm:table-cell whitespace-nowrap tabular-nums">
                      {formatBytes(item.fileSize)}
                    </td>
                    <td className="py-3 px-2 text-slate-500 dark:text-slate-400 hidden md:table-cell whitespace-nowrap">
                      {formatRelativeTime(item.updatedAt)}
                    </td>
                    <td className="py-3 px-2 text-slate-500 dark:text-slate-400 hidden lg:table-cell whitespace-nowrap">
                      {formatExpiry(item.expiresAt, item.isPinned)}
                    </td>
                    <td className="py-3 pl-2 pr-4">
                      <div className="flex items-center justify-end gap-0.5">
                        {item.type === 'text' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await copyTextToClipboard(item.content || '');
                              onNotify(ok ? '已复制文本' : '复制失败', !ok);
                            }}
                            className="p-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/15 cursor-pointer"
                            title="复制文本"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <>
                            {item.type === 'image' && (
                              <button
                                type="button"
                                onClick={() => onPreviewImage(item)}
                                className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 cursor-pointer"
                                title="预览图片"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <a
                              href={`/api/files/${item.id}`}
                              download={item.fileName || undefined}
                              className="p-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/15"
                              title="下载"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onEdit(item)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="编辑"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onShare(item)}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            item.share
                              ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15'
                              : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                          title="分享链接"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePin(item)}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            item.isPinned
                              ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15'
                              : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                          title="置顶"
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <ConfirmDeleteButton onConfirm={() => onDelete(item)} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
