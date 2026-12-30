import {
  FileArchive,
  FileAudio,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileVideo,
  File as FileIcon,
  Package,
} from 'lucide-react';

interface FileTypeIconProps {
  fileName?: string | null;
  mimeType?: string | null;
  size?: 'sm' | 'md';
}

export function FileTypeIcon({ fileName, mimeType, size = 'md' }: FileTypeIconProps) {
  const ext = (fileName || '').split('.').pop()?.toLowerCase() || '';
  const mime = (mimeType || '').toLowerCase();

  let Icon = FileIcon;
  let colorClass = 'bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300';

  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(ext) || mime.includes('zip') || mime.includes('archive')) {
    Icon = FileArchive;
    colorClass = 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300';
  } else if (['mp4', 'mov', 'mkv', 'webm', 'avi', 'flv'].includes(ext) || mime.startsWith('video/')) {
    Icon = FileVideo;
    colorClass = 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300';
  } else if (['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a'].includes(ext) || mime.startsWith('audio/')) {
    Icon = FileAudio;
    colorClass = 'bg-pink-100 text-pink-600 dark:bg-pink-500/15 dark:text-pink-300';
  } else if (['pdf', 'doc', 'docx', 'txt', 'md', 'rtf'].includes(ext) || mime.includes('pdf')) {
    Icon = FileText;
    colorClass = 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300';
  } else if (['xls', 'xlsx', 'csv', 'numbers'].includes(ext)) {
    Icon = FileSpreadsheet;
    colorClass = 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300';
  } else if (['js', 'ts', 'tsx', 'jsx', 'py', 'go', 'rs', 'java', 'json', 'yaml', 'yml', 'sh', 'sql', 'html', 'css'].includes(ext)) {
    Icon = FileCode2;
    colorClass = 'bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300';
  } else if (['exe', 'msi', 'dmg', 'pkg', 'apk', 'ipa', 'deb', 'rpm', 'appimage'].includes(ext)) {
    Icon = Package;
    colorClass = 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300';
  }

  const boxClass = size === 'sm' ? 'w-9 h-9 rounded-lg' : 'w-11 h-11 rounded-xl';
  const iconClass = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';

  return (
    <div className={`${boxClass} ${colorClass} flex items-center justify-center shrink-0`}>
      <Icon className={iconClass} />
    </div>
  );
}
