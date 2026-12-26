import { useId, useState } from 'react';
import { useBotStation } from '../stores/useBotStationStore';
import type { VpsSnapshot } from '../types';

interface TelemetryChartProps {
  data: VpsSnapshot[];
  metric: 'cpu' | 'memory' | 'network';
  height?: number;
}

export function TelemetryChart({ data, metric, height = 240 }: TelemetryChartProps) {
  const { settings } = useBotStation();
  const isDark = settings.theme === 'dark';
  const gradId = useId();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 820;
  const padL = 44;
  const padR = 14;
  const padT = 18;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const seriesA = data.map((d) => {
    if (metric === 'cpu') return d.cpuPercent;
    if (metric === 'memory') return (d.memoryUsedGb / Math.max(1, d.memoryTotalGb)) * 100;
    return d.netRxKbps;
  });

  const seriesB = metric === 'network' ? data.map((d) => d.netTxKbps) : null;

  const maxVal =
    metric === 'network'
      ? Math.max(200, ...seriesA, ...(seriesB ?? [])) * 1.15
      : 100;

  const toPoints = (vals: number[]) =>
    vals.map((v, i) => {
      const x = padL + (vals.length <= 1 ? innerW : (i / (vals.length - 1)) * innerW);
      const y = padT + innerH - (Math.min(maxVal, Math.max(0, v)) / maxVal) * innerH;
      return { x, y, v };
    });

  const ptsA = toPoints(seriesA);
  const ptsB = seriesB ? toPoints(seriesB) : null;

  const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const cx = (prev.x + curr.x) / 2;
      d += ` C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }
    return d;
  };

  const lineA = buildSmoothPath(ptsA);
  const areaA =
    ptsA.length > 0
      ? `${lineA} L ${ptsA[ptsA.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${ptsA[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';
  const lineB = ptsB ? buildSmoothPath(ptsB) : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const strokeColor =
    metric === 'memory'
      ? isDark
        ? '#e4e4e7'
        : '#3f3f46'
      : isDark
      ? '#bef264'
      : '#18181b';
  const fillColor =
    metric === 'memory'
      ? isDark
        ? '#e4e4e7'
        : '#3f3f46'
      : isDark
      ? '#a3e635'
      : '#18181b';
  const unit = metric === 'network' ? ' KB/s' : '%';

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (ptsA.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padL, Math.min(width - padR, relX));
    const ratio = (clamped - padL) / innerW;
    const idx = Math.round(ratio * (ptsA.length - 1));
    setHoverIdx(Math.max(0, Math.min(ptsA.length - 1, idx)));
  };

  const activePoint = hoverIdx !== null ? ptsA[hoverIdx] : null;
  const activeSnap = hoverIdx !== null ? data[hoverIdx] : null;
  const tooltipLeftPct = activePoint ? (activePoint.x / width) * 100 : 0;

  return (
    <div className="relative w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full cursor-crosshair select-none"
        style={{ height }}
        role="img"
        aria-label={`${metric} telemetry chart`}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillColor} stopOpacity={isDark ? '0.22' : '0.14'} />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {yTicks.map((t) => {
          const y = padT + innerH - t * innerH;
          const label = Math.round(t * maxVal);
          return (
            <g key={t}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                className="stroke-zinc-200/80 dark:stroke-white/[0.06]"
                strokeDasharray={t === 0 ? undefined : '2 5'}
                strokeWidth="1"
              />
              <text
                x={padL - 10}
                y={y + 4}
                textAnchor="end"
                className="fill-zinc-400 dark:fill-zinc-500 font-mono text-[10px]"
              >
                {label}
                {t === 1 && metric !== 'network' ? '%' : ''}
              </text>
            </g>
          );
        })}

        {areaA && <path d={areaA} fill={`url(#${gradId})`} className="transition-opacity duration-300" />}
        {lineA && (
          <path
            key={`${metric}-${isDark}`}
            d={lineA}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2"
            strokeLinecap="round"
            className="r2-line-draw"
          />
        )}
        {lineB && (
          <path
            key={`${metric}-b-${isDark}`}
            d={lineB}
            fill="none"
            stroke={isDark ? '#71717a' : '#a1a1aa'}
            strokeWidth="1.6"
            strokeDasharray="4 4"
            strokeLinecap="round"
            className="r2-line-draw"
          />
        )}

        {activePoint && (
          <g>
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1={padT}
              y2={padT + innerH}
              stroke={strokeColor}
              strokeOpacity="0.35"
              strokeWidth="1"
              strokeDasharray="2 3"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.5"
              fill={strokeColor}
              className="stroke-white dark:stroke-[#111114]"
              strokeWidth="2"
            />
            {ptsB && hoverIdx !== null && ptsB[hoverIdx] && (
              <circle
                cx={ptsB[hoverIdx].x}
                cy={ptsB[hoverIdx].y}
                r="3.5"
                fill={isDark ? '#71717a' : '#a1a1aa'}
                className="stroke-white dark:stroke-[#111114]"
                strokeWidth="2"
              />
            )}
          </g>
        )}

        {data.length > 0 && (
          <>
            <text
              x={padL}
              y={height - 6}
              className="fill-zinc-400 dark:fill-zinc-500 font-mono text-[10px]"
            >
              {new Date(data[0].timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </text>
            <text
              x={width - padR}
              y={height - 6}
              textAnchor="end"
              className="fill-zinc-400 dark:fill-zinc-500 font-mono text-[10px]"
            >
              Now
            </text>
          </>
        )}
      </svg>

      {activePoint && activeSnap && (
        <div
          className="pointer-events-none absolute top-2 z-10 rounded-lg border border-zinc-900/10 dark:border-white/[0.12] bg-white/95 dark:bg-[#0c0c0f]/95 px-3 py-2 text-[11px] font-mono shadow-lg backdrop-blur-md"
          style={{
            left: tooltipLeftPct > 72 ? undefined : `${Math.min(72, tooltipLeftPct + 2)}%`,
            right: tooltipLeftPct > 72 ? `${Math.max(2, 100 - tooltipLeftPct + 2)}%` : undefined,
          }}
        >
          <div className="text-zinc-400">
            {new Date(activeSnap.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </div>
          <div className="mt-0.5 font-semibold text-zinc-900 dark:text-lime-300 tabular-nums">
            {metric === 'network'
              ? `RX ${activeSnap.netRxKbps.toFixed(0)} · TX ${activeSnap.netTxKbps.toFixed(0)}${unit}`
              : metric === 'memory'
              ? `${activeSnap.memoryUsedGb.toFixed(2)} GB (${activePoint.v.toFixed(1)}%)`
              : `${activePoint.v.toFixed(1)}%`}
          </div>
        </div>
      )}
    </div>
  );
}
