import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';

interface ConfirmDeleteButtonProps {
  onConfirm: () => void | Promise<void>;
  label?: string;
  compact?: boolean;
}

export function ConfirmDeleteButton({
  onConfirm,
  label = '确认删除',
  compact = true,
}: ConfirmDeleteButtonProps) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  if (armed) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setArmed(false);
          onConfirm();
        }}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium shadow-xs transition cursor-pointer"
      >
        <Trash2 className="w-3 h-3" />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setArmed(true);
      }}
      className={
        compact
          ? 'p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15 transition cursor-pointer'
          : 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15 transition cursor-pointer'
      }
      title="删除"
    >
      <Trash2 className="w-3.5 h-3.5" />
      {!compact && <span>删除</span>}
    </button>
  );
}
