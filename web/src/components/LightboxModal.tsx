import { useEffect } from 'react';
import { X, Download, Copy } from 'lucide-react';
import { copyImageUrlToClipboard, formatBytes } from '../api';

interface LightboxModalProps {
  src: string;
  downloadUrl: string;
  fileName: string;
  fileSize?: number;
  dimensions?: string;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function LightboxModal({
  src,
  downloadUrl,
  fileName,
  fileSize,
  dimensions,
  onClose,
  onNotify,
}: LightboxModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleCopy() {
    try {
      const ok = await copyImageUrlToClipboard(src);
      onNotify(ok ? '图片已复制到剪贴板' : '浏览器不支持直接复制图片，请点击下载', !ok);
    } catch {
      onNotify('复制图片失败', true);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl flex items-center justify-between text-white/90 text-xs mb-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="truncate">
          <span className="font-medium">{fileName}</span>
          {fileSize !== undefined && (
            <span className="text-white/60 ml-2">
              {formatBytes(fileSize)}
              {dimensions ? ` · ${dimensions}` : ''}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> 复制图片
          </button>
          <a
            href={downloadUrl}
            download={fileName}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 transition"
          >
            <Download className="w-3.5 h-3.5" /> 下载原图
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <img
        src={src}
        alt={fileName}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[82vh] max-w-full object-contain rounded-xl shadow-2xl"
      />
    </div>
  );
}
