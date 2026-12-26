export const surface = {
  canvas: 'bg-[#f5f5f2] text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100',
  panel:
    'bg-white dark:bg-[#111114] border border-zinc-900/[0.08] dark:border-white/[0.075] shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:shadow-[0_1px_0_rgba(255,255,255,0.035)_inset]',
  panelHover:
    'transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-zinc-900/[0.16] dark:hover:border-lime-300/30',
  subtle: 'bg-zinc-100/80 dark:bg-white/[0.04]',
  divider: 'border-zinc-900/[0.08] dark:border-white/[0.07]',
  input:
    'w-full rounded-lg border border-zinc-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0b0b0e] px-3.5 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 transition-colors focus:border-zinc-900 dark:focus:border-lime-300/70 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-lime-300/15',
  btnPrimary:
    'inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-900 text-white dark:bg-[#bef264] dark:text-[#09090b] px-4 py-2 text-sm font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.2)] hover:bg-zinc-800 dark:hover:bg-[#d9f99d] active:scale-[0.98] transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed',
  btnSecondary:
    'inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300/90 dark:border-white/[0.1] bg-white dark:bg-white/[0.03] px-3.5 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.07] hover:border-zinc-400/70 dark:hover:border-white/[0.18] active:scale-[0.98] transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap shrink-0 disabled:opacity-50',
  btnDanger:
    'inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 active:scale-[0.98] transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap shrink-0 disabled:opacity-50',
  btnGhost:
    'inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 active:scale-[0.97] transition-all duration-150 whitespace-nowrap shrink-0',
} as const;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatUptime(seconds: number): string {
  if (seconds <= 0) return '0m';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}
