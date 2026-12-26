import { X } from 'lucide-react';
import { useBotStation } from '../stores/useBotStationStore';

export function ToastStack() {
  const { toasts, dismissToast } = useBotStation();
  if (toasts.length === 0) return null;

  const tone = (kind: string) => {
    switch (kind) {
      case 'success':
        return 'border-lime-500/40 dark:border-lime-300/35 bg-white dark:bg-[#141418] text-zinc-900 dark:text-zinc-100';
      case 'warning':
        return 'border-amber-500/40 bg-white dark:bg-[#141418] text-zinc-900 dark:text-zinc-100';
      case 'error':
        return 'border-red-500/40 bg-white dark:bg-[#141418] text-zinc-900 dark:text-zinc-100';
      default:
        return 'border-zinc-300 dark:border-white/[0.12] bg-white dark:bg-[#141418] text-zinc-900 dark:text-zinc-100';
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[120] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-xl backdrop-blur-md r2-toast-enter ${tone(t.kind)}`}
          role="status"
        >
          <span>{t.message}</span>
          <button
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
