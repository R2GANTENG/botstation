interface SparklineProps {
  values: number[];
  healthy?: boolean;
}

export function Sparkline({ values, healthy = true }: SparklineProps) {
  const width = 96;
  const height = 24;
  if (values.length < 2) {
    return <span className="text-xs text-slate-400 font-mono">—</span>;
  }
  const max = Math.max(10, ...values);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - 2 - (v / max) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline
        fill="none"
        stroke={healthy ? '#2563eb' : '#dc2626'}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}
