export function Sparkline({ data, width = 120, height = 34, color }: { data: number[]; width?: number; height?: number; color?: string }) {
  const pts = data.filter((x) => Number.isFinite(x));
  if (pts.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const c = color ?? (pts[pts.length - 1] >= pts[0] ? "var(--up)" : "var(--down)");
  const d = pts.map((v, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`).join("");
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" style={{ display: "block" }}>
      <path d={`${d}L${width},${height}L0,${height}Z`} fill={c} opacity={0.08} />
      <path d={d} fill="none" stroke={c} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Minimal responsive SVG line chart for non-price series (macro, equity curves). */
export function LineChartSvg({
  series,
  height = 220,
  yFormat = (v: number) => v.toFixed(1),
}: {
  series: { name: string; color: string; points: { t: string; v: number }[]; dashed?: boolean }[];
  height?: number;
  yFormat?: (v: number) => string;
}) {
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) return <div className="empty">Pas assez de points pour tracer la série.</div>;
  const times = [...new Set(all.map((p) => p.t))].sort();
  const tIndex = new Map(times.map((t, i) => [t, i]));
  const vals = all.map((p) => p.v);
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const W = 800;
  const H = height;
  const padL = 52;
  const padB = 22;
  const x = (t: string) => padL + ((tIndex.get(t) as number) / Math.max(1, times.length - 1)) * (W - padL - 8);
  const y = (v: number) => 8 + (1 - (v - min) / (max - min)) * (H - padB - 8);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => min + k * (max - min));
  const xt = [0, Math.floor(times.length / 2), times.length - 1].map((i) => times[i]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={series.map((s) => s.name).join(", ")}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - 4} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
          <text x={padL - 6} y={y(t) + 4} fill="var(--text-3)" fontSize={11} textAnchor="end" fontFamily="var(--mono)">
            {yFormat(t)}
          </text>
        </g>
      ))}
      {min < 0 && max > 0 && <line x1={padL} x2={W - 4} y1={y(0)} y2={y(0)} stroke="var(--text-3)" strokeDasharray="3 3" />}
      {xt.map((t, i) => (
        <text key={i} x={x(t)} y={H - 5} fill="var(--text-3)" fontSize={11} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} fontFamily="var(--mono)">
          {t.slice(0, 7)}
        </text>
      ))}
      {series.map((s) => (
        <path
          key={s.name}
          d={s.points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("")}
          fill="none"
          stroke={s.color}
          strokeWidth={1.6}
          strokeDasharray={s.dashed ? "5 4" : undefined}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

export const PALETTE = ["#FF9E32", "#7CB7FF", "#36D399", "#C084FC", "#FB7185", "#FBBF24", "#2DD4BF", "#A3A3A3"];
