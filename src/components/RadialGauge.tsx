interface RadialGaugeProps {
  percent: number;
  label: string;
  valueText: string;
  subText: string;
  tone?: 'lime' | 'blue' | 'sky' | 'emerald' | 'amber' | 'red';
}

const STROKE_MAP = {
  lime: 'stroke-zinc-900 dark:stroke-[#bef264]',
  blue: 'stroke-zinc-900 dark:stroke-[#bef264]',
  sky: 'stroke-zinc-700 dark:stroke-[#a3e635]',
  emerald: 'stroke-emerald-600 dark:stroke-emerald-400',
  amber: 'stroke-amber-500 dark:stroke-amber-400',
  red: 'stroke-red-500 dark:stroke-red-400',
} as const;

export function RadialGauge({
  percent,
  label,
  valueText,
  subText,
  tone = 'lime',
}: RadialGaugeProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const bars = 12;
  const filled = Math.round((clamped / 100) * bars);

  return (
    <div className="flex h-full flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{label}</div>
          <div
            className="mt-1.5 text-[28px] leading-none font-bold tracking-[-0.03em] tabular-nums text-zinc-950 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {valueText}
          </div>
        </div>
        <span className="font-mono text-xs font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
          {Math.round(clamped)}%
        </span>
      </div>

      <div className="space-y-2.5">
        {/* Precision segmented instrument meter */}
        <div className="grid grid-cols-12 gap-1" aria-hidden="true">
          {Array.from({ length: bars }).map((_, idx) => {
            const active = idx < filled;
            return (
              <span
                key={idx}
                className={`h-2 rounded-[2px] transition-all duration-300 ${
                  active
                    ? tone === 'red'
                      ? 'bg-red-500'
                      : tone === 'amber'
                      ? 'bg-amber-500'
                      : tone === 'emerald'
                      ? 'bg-emerald-500 dark:bg-emerald-400'
                      : 'bg-zinc-900 dark:bg-[#bef264]'
                    : 'bg-zinc-200/90 dark:bg-white/[0.08]'
                }`}
              />
            );
          })}
        </div>
        <div className="truncate font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
          {subText}
        </div>
      </div>
      <span className="sr-only">{STROKE_MAP[tone]}</span>
    </div>
  );
}
