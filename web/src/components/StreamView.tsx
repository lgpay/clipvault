import { useState, type RefObject } from 'react';
import {
  Copy,
  Download,
  Pin,
  Share2,
  Pencil,
  FileText,
  Image as ImageIcon,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Check,
  Link2,
  Search,
  X,
  ZoomIn,
  File as FileIcon,
} from 'lucide-react';
import type { ClipboardItemData, StatsData } from '../types';
import {
  copyImageUrlToClipboard,
  copyTextToClipboard,
  formatBytes,
  formatExpiry,
  formatRelativeTime,
} from '../api';
import { FileTypeIcon } from './FileTypeIcon';
import { ConfirmDeleteButton } from './ConfirmButton';

interface StreamViewProps {
  items: ClipboardItemData[];
  stats: StatsData | null;
  activeCategory: string;
  onChangeCategory: (cat: string) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onTogglePin: (item: ClipboardItemData) => void;
  onEdit: (item: ClipboardItemData) => void;
  onShare: (item: ClipboardItemData) => void;
  onDelete: (item: ClipboardItemData) => void;
  onPreviewImage: (item: ClipboardItemData) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const URL_REGEX = /(https?:\/\/[^\s<>"']+)/g;

function looksLikeCode(text: string): boolean {
  const lines = text.split('\n');
  if (lines.length < 2) return false;
  const codeHints = /(^\s{2,}|[{};=>]|function |const |import |def |SELECT |curl |docker |^#!)/m;
  return codeHints.test(text);
}

function renderTextWithLinks(text: string) {
  const parts = text.split(URL_REGEX);
  return parts.map((part, idx) => {
    if (part.startsWith('http://') || part.startsWith('https://')) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-blue-600 dark:text-blue-400 hover:underline break-all inline-flex items-center gap-0.5"
        >
          {part}
          <ExternalLink className="w-3 h-3 inline shrink-0" />
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function StreamView({
  items,
  stats,
  activeCategory,
  onChangeCategory,
  searchQuery,
  onChangeSearch,
  searchInputRef,
  onTogglePin,
  onEdit,
  onShare,
  onDelete,
  onPreviewImage,
  onNotify,
}: StreamViewProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filterPills = [
    { id: 'all', label: '全部', count: stats?.totalCount },
    { id: 'text', label: '文本', count: stats?.textCount },
    { id: 'image', label: '图片', count: stats?.imageCount },
    { id: 'file', label: '文件', count: stats?.fileCount },
    { id: 'shared', label: '已分享', count: stats?.activeShares },
  ];

  async function handleCopyText(item: ClipboardItemData) {
    if (!item.content) return;
    const ok = await copyTextToClipboard(item.content);
    if (ok) {
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
      onNotify('文本已复制到剪贴板');
    } else {
      onNotify('复制失败，请手动选中复制', true);
    }
  }

  async function handleCopyImage(item: ClipboardItemData) {
    try {
      const ok = await copyImageUrlToClipboard(`/api/files/${item.id}?inline=1`);
      if (ok) {
        setCopiedId(item.id);
        setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
        onNotify('图片已复制到剪贴板');
      } else {
        onNotify('当前浏览器不支持直接复制图片，请点击下载', true);
      }
    } catch {
      onNotify('复制图片失败，请点击下载原图', true);
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Quick Filter & Search Bar right in Stream View */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {filterPills.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => onChangeCategory(pill.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                activeCategory === pill.id
                  ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span>{pill.label}</span>
              {pill.count !== undefined && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    activeCategory === pill.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {pill.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-56 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="搜索内容或文件名 (按 /)"
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-full border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 outline-none transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 py-14 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <FileText className="w-6 h-6" />
          </div>
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {searchQuery || activeCategory !== 'all' ? '没有匹配的剪贴板条目' : '云剪贴板还是空的'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {searchQuery || activeCategory !== 'all' ? (
              <button
                type="button"
                onClick={() => {
                  onChangeCategory('all');
                  onChangeSearch('');
                }}
                className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                清除筛选条件
              </button>
            ) : (
              <>
                直接按{' '}
                <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 font-mono">
                  Ctrl+V
                </kbd>{' '}
                粘贴文本/截图，或拖拽任意文件到此处
              </>
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isLongText =
              item.type === 'text' &&
              ((item.content?.length || 0) > 360 || (item.content?.split('\n').length || 0) > 7);
            const isExpanded = Boolean(expandedIds[item.id]);
            const isCode = item.type === 'text' && item.content ? looksLikeCode(item.content) : false;

            return (
              <article
                key={item.id}
                className={`group bg-white dark:bg-slate-900 rounded-2xl border transition-all duration-200 ${
                  item.isPinned
                    ? 'border-amber-300/80 dark:border-amber-500/35 bg-amber-50/20 dark:bg-amber-500/[0.04] shadow-xs'
                    : 'border-slate-200/85 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs hover:shadow-md hover:shadow-slate-200/40 dark:hover:shadow-black/20'
                }`}
              >
                {/* Card Header */}
                <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center gap-2 min-w-0 text-xs text-slate-500 dark:text-slate-400">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${
                        item.type === 'text'
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                          : item.type === 'image'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
                      }`}
                    >
                      {item.type === 'text' ? (
                        <FileText className="w-3 h-3" />
                      ) : item.type === 'image' ? (
                        <ImageIcon className="w-3 h-3" />
                      ) : (
                        <FileIcon className="w-3 h-3" />
                      )}
                      {item.type === 'text' ? '文本' : item.type === 'image' ? '图片' : '文件'}
                    </span>

                    {item.isPinned && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-medium">
                        <Pin className="w-3 h-3" /> 置顶
                      </span>
                    )}

                    {item.share && (
                      <button
                        type="button"
                        onClick={() => onShare(item)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/25 font-medium cursor-pointer transition"
                        title="已开启外链分享，点击管理"
                      >
                        <Link2 className="w-3 h-3" /> 已分享
                      </button>
                    )}

                    <span className="truncate hidden sm:inline">
                      {item.sourceDevice} · {formatRelativeTime(item.createdAt)}
                    </span>
                    <span className="truncate sm:hidden">{formatRelativeTime(item.createdAt)}</span>
                  </div>

                  <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                    {formatExpiry(item.expiresAt, item.isPinned)}
                  </span>
                </div>

                {/* Card Body */}
                <div className="px-4 py-3">
                  {item.title && (
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                      {item.title}
                    </div>
                  )}

                  {item.type === 'text' && item.content && (
                    <div
                      onDoubleClick={() => handleCopyText(item)}
                      title="双击可快速复制全文"
                      className="cursor-text"
                    >
                      <div
                        className={`text-sm whitespace-pre-wrap break-words leading-relaxed ${
                          isCode
                            ? 'font-mono text-xs bg-slate-50 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800 rounded-xl p-3 text-slate-800 dark:text-slate-200'
                            : 'text-slate-800 dark:text-slate-100'
                        } ${isLongText && !isExpanded ? 'line-clamp-6' : ''}`}
                      >
                        {renderTextWithLinks(item.content)}
                      </div>
                      {isLongText && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" /> 收起
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" /> 展开全文（{item.content.length} 字）
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}

                  {item.type === 'image' && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => onPreviewImage(item)}
                        className="group/img relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 w-fit max-w-full cursor-zoom-in"
                      >
                        <img
                          src={`/api/files/${item.id}/thumb`}
                          alt={item.fileName || 'image'}
                          loading="lazy"
                          className="max-h-64 max-w-full object-contain group-hover/img:scale-[1.02] transition duration-200"
                        />
                        <div className="absolute inset-0 bg-slate-950/0 group-hover/img:bg-slate-950/25 transition flex items-center justify-center">
                          <span className="opacity-0 group-hover/img:opacity-100 transition inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-medium backdrop-blur-xs">
                            <ZoomIn className="w-3.5 h-3.5" /> 查看原图
                          </span>
                        </div>
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 min-w-0">
                        <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {item.fileName}
                        </div>
                        <div>
                          {formatBytes(item.fileSize)}
                          {item.width && item.height ? ` · ${item.width} × ${item.height}` : ''}
                        </div>
                      </div>
                    </div>
                  )}

                  {item.type === 'file' && (
                    <div className="flex items-center gap-3.5 p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
                      <FileTypeIcon fileName={item.fileName} mimeType={item.mimeType} />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                          {item.fileName || '未命名文件'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {formatBytes(item.fileSize)} · {item.mimeType || 'application/octet-stream'}
                        </div>
                      </div>
                      <a
                        href={`/api/files/${item.id}`}
                        download={item.fileName || undefined}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-medium shrink-0 shadow-xs transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        下载
                      </a>
                    </div>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50/60 dark:bg-slate-800/35 rounded-b-2xl border-t border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center gap-1.5">
                    {item.type === 'text' && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(item)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                          copiedId === item.id
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25'
                        }`}
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === item.id ? '已复制' : '复制文本'}
                      </button>
                    )}

                    {item.type === 'image' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyImage(item)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                            copiedId === item.id
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25'
                          }`}
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === item.id ? '已复制' : '复制图片'}
                        </button>
                        <a
                          href={`/api/files/${item.id}`}
                          download={item.fileName || undefined}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          下载原图
                        </a>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onEdit(item)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition cursor-pointer"
                      title="编辑"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onShare(item)}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        item.share
                          ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25'
                          : 'text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                      }`}
                      title="分享链接"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePin(item)}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        item.isPinned
                          ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25'
                          : 'text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                      }`}
                      title={item.isPinned ? '取消置顶' : '置顶'}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <ConfirmDeleteButton onConfirm={() => onDelete(item)} />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
