import { money } from "@/lib/format";
import type { PriceCheck } from "@/lib/types";

/** Price history: one point per successful check. */
export function PriceChart({ checks, currency, target, paid }: { checks: PriceCheck[]; currency: string; target: number | null; paid: number | null }) {
  const pts = checks.filter((c) => c.found && c.price !== null);
  if (pts.length < 2) return <p className="muted small">The chart appears after the second price check.</p>;
  const W = 640, H = 200, L = 52, R = 12, T = 12, B = 28;
  const vals = pts.map((p) => p.price!);
  const refs = [target, paid].filter((x): x is number => x !== null);
  let lo = Math.min(...vals, ...refs), hi = Math.max(...vals, ...refs);
  const pad = Math.max((hi - lo) * 0.12, 5);
  lo -= pad; hi += pad;
  const t0 = new Date(pts[0].checked_at).getTime(), t1 = new Date(pts[pts.length - 1].checked_at).getTime() || t0 + 1;
  const x = (t: string) => L + ((new Date(t).getTime() - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.checked_at).toFixed(1)},${y(p.price!).toFixed(1)}`).join(" ");
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  const fmtD = (t: string) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Price history">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
          <text x={L - 8} y={y(v) + 4} textAnchor="end" className="axis">{money(v, currency)}</text>
        </g>
      ))}
      {target !== null && (
        <g>
          <line x1={L} x2={W - R} y1={y(target)} y2={y(target)} stroke="var(--good)" strokeDasharray="4 4" />
          <text x={W - R} y={y(target) - 5} textAnchor="end" className="axis good">target</text>
        </g>
      )}
      {paid !== null && (
        <g>
          <line x1={L} x2={W - R} y1={y(paid)} y2={y(paid)} stroke="var(--muted)" strokeDasharray="2 4" />
          <text x={W - R} y={y(paid) - 5} textAnchor="end" className="axis">paid</text>
        </g>
      )}
      <path d={d} fill="none" stroke="var(--line)" strokeWidth="2" strokeLinejoin="round" />
      {pts.map((p) => (
        <circle key={p.id} cx={x(p.checked_at)} cy={y(p.price!)} r="2.5" fill="var(--line)">
          <title>{`${fmtD(p.checked_at)}: ${money(p.price, currency)}`}</title>
        </circle>
      ))}
      <circle cx={x(last.checked_at)} cy={y(last.price!)} r="4" fill="var(--line)" />
      <text x={L} y={H - 8} className="axis">{fmtD(pts[0].checked_at)}</text>
      <text x={W - R} y={H - 8} textAnchor="end" className="axis">{fmtD(last.checked_at)}</text>
    </svg>
  );
}
