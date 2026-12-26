import type { LucideIcon } from 'lucide-react';
import { surface } from '../styles/theme';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ icon: Icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-xl px-6 py-12 text-center ${surface.panel}`}>
      <Icon className="h-7 w-7 text-slate-400 dark:text-slate-500" />
      <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{description}</p>
      {actionLabel && onAction && (
        <button onClick={onAction} className={`mt-5 ${surface.btnPrimary}`}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
