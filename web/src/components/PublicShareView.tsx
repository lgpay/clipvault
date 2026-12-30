import { useEffect, useState, type FormEvent } from 'react';
import {
  Clipboard,
  Copy,
  Download,
  Lock,
  Check,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { api, copyTextToClipboard, formatBytes, formatRelativeTime } from '../api';
import { LightboxModal } from './LightboxModal';
import { FileTypeIcon } from './FileTypeIcon';

interface PublicShareViewProps {
  code: string;
}

export function PublicShareView({ code }: PublicShareViewProps) {
  const [token, setToken] = useState<string>('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getPublicShare>> | null>(null);

  async function fetchShare(accessToken?: string) {
    setLoading(true);
    setError('');
    try {
      const res = await api.getPublicShare(code, accessToken);
      setData(res);
      setRequiresPassword(res.requiresPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : '分享链接不存在或已失效');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchShare();
  }, [code]);

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    setVerifying(true);
    setError('');
    try {
      const res = await api.verifyPublicShare(code, password);
      setToken(res.token);
      await fetchShare(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : '提取码不正确');
    } finally {
      setVerifying(false);
    }
  }

  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : '';
  const fileUrl = `/api/public/share/${encodeURIComponent(code)}/file${tokenQuery}`;
  const inlineImageUrl = `/api/public/share/${encodeURIComponent(code)}/file${
    token ? `?token=${encodeURIComponent(token)}&inline=1` : '?inline=1'
  }`;
  const thumbUrl = `/api/public/share/${encodeURIComponent(code)}/thumb${tokenQuery}`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl shadow-slate-200/60 dark:shadow-black/40 overflow-hidden animate-modal">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center">
              <Clipboard className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">ClipVault 分享</div>
              <div className="text-[11px] text-slate-400">单条安全外链</div>
            </div>
          </div>
          {data?.expiresAt && (
            <span className="text-[11px] text-slate-400">
              有效期至 {new Date(data.expiresAt).toLocaleString()}
            </span>
          )}
        </div>

        <div className="p-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center text-slate-400 gap-2 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              正在加载分享内容...
            </div>
          ) : error && !requiresPassword ? (
            <div className="py-10 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
              <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{error}</div>
            </div>
          ) : requiresPassword ? (
            <form onSubmit={handleVerify} className="max-w-xs mx-auto py-6 space-y-3">
              <div className="text-center">
                <Lock className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto mb-2" />
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  此分享受提取码保护
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  请输入提取码以查看或下载内容
                </div>
              </div>
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoFocus
                placeholder="输入提取码"
                className="w-full px-3.5 py-2.5 text-sm text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none"
              />
              {error && <div className="text-xs text-red-500 text-center">{error}</div>}
              <button
                type="submit"
                disabled={verifying}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                {verifying && <Loader2 className="w-4 h-4 animate-spin" />}
                验证并查看
              </button>
            </form>
          ) : data?.item ? (
            <div className="space-y-4">
              {data.item.title && (
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {data.item.title}
                </div>
              )}

              {data.item.type === 'text' && (
                <>
                  <pre className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words font-sans leading-relaxed max-h-[55vh] overflow-y-auto">
                    {data.item.content}
                  </pre>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(data.item?.content || '');
                      if (ok) {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1600);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? '已复制到剪贴板' : '一键复制全文'}
                  </button>
                </>
              )}

              {data.item.type === 'image' && (
                <div className="space-y-3">
                  <div
                    onClick={() => setLightboxOpen(true)}
                    className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 flex justify-center cursor-zoom-in"
                  >
                    <img
                      src={thumbUrl}
                      alt={data.item.fileName || 'shared image'}
                      className="max-h-96 object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate">
                      {data.item.fileName} · {formatBytes(data.item.fileSize)}
                    </span>
                    <a
                      href={fileUrl}
                      download={data.item.fileName || undefined}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium shrink-0"
                    >
                      <Download className="w-4 h-4" /> 下载原图
                    </a>
                  </div>
                </div>
              )}

              {data.item.type === 'file' && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <FileTypeIcon fileName={data.item.fileName} mimeType={data.item.mimeType} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 break-all">
                      {data.item.fileName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {formatBytes(data.item.fileSize)} · 分享于{' '}
                      {formatRelativeTime(data.item.createdAt)}
                    </div>
                  </div>
                  <a
                    href={fileUrl}
                    download={data.item.fileName || undefined}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shrink-0"
                  >
                    <Download className="w-4 h-4" /> 下载文件
                  </a>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {lightboxOpen && data?.item && (
        <LightboxModal
          src={inlineImageUrl}
          downloadUrl={fileUrl}
          fileName={data.item.fileName || 'image'}
          fileSize={data.item.fileSize}
          dimensions={
            data.item.width && data.item.height ? `${data.item.width} × ${data.item.height}` : undefined
          }
          onClose={() => setLightboxOpen(false)}
          onNotify={() => {}}
        />
      )}
    </div>
  );
}
