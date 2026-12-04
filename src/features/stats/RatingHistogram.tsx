import React from "react";
import { RATING_CHART_MIN, joinAnd, plural } from "@/lib/stats";

type Histogram = { bins: number[]; total: number; mean: number | null };

const SLOT = 30;
const BAR = 18;
const TOP = 14; // room for the peak's count label
const PLOT = 100;
const AXIS = 16;
const BASE = TOP + PLOT;

/** SVG path of a column standing on `base`, rounded (4px) only at its data end, flat on the baseline. */
function columnPath(x: number, base: number, width: number, height: number): string {
  const r = Math.min(4, width / 2, height);
  const top = base - height;
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${base}Z`;
}

/** Ten fixed bins (1-10); below RATING_CHART_MIN ratings the non-empty bins as text. */
export default function RatingHistogram({ histogram }: { histogram: Histogram }) {
  const { bins, total, mean } = histogram;
  const average = `Average ${mean?.toFixed(1) ?? "-"} · ${plural(total, "rating")}`;

  // Both modes carry data-rating-bin / data-count so the signed-in harness reads a bin either way.
  if (total < RATING_CHART_MIN) {
    return (
      <div className="flex flex-col gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-white/80">
          {bins.map((n, i) =>
            n > 0 ? (
              <li key={i} data-rating-bin={i + 1} data-count={n}>
                {`${i + 1}: ${plural(n, "rating")}`}
              </li>
            ) : null,
          )}
        </ul>
        <p className="text-sm text-muted">{average}</p>
      </div>
    );
  }

  const max = Math.max(...bins);
  const modes = bins.flatMap((n, i) => (n === max ? [i + 1] : []));
  const summary = `Your ratings from 1 to 10: most often ${joinAnd(modes.map(String))} (${plural(max, "rating")}${
    modes.length > 1 ? " each" : ""
  }), average ${mean?.toFixed(1)} across ${plural(total, "rating")}.`;

  return (
    <div className="flex flex-col gap-2">
      <div role="img" aria-label={summary}>
        <svg aria-hidden="true" viewBox={`0 0 ${SLOT * 10} ${BASE + AXIS}`} className="h-auto w-full max-w-sm">
          {bins.map((n, i) => {
            const height = (n / max) * PLOT;
            const x = i * SLOT + (SLOT - BAR) / 2;
            return (
              <g key={i}>
                <title>{`${i + 1}: ${plural(n, "rating")}`}</title>
                {/* Hover target: the whole slot, not just the bar. */}
                <rect x={i * SLOT} y={0} width={SLOT} height={BASE + AXIS} fill="transparent" />
                {n > 0 && <path d={columnPath(x, BASE, BAR, height)} className="fill-accent" />}
                {modes.includes(i + 1) && (
                  <text x={x + BAR / 2} y={BASE - height - 4} textAnchor="middle" className="fill-white text-[10px]">
                    {n}
                  </text>
                )}
                <text x={x + BAR / 2} y={BASE + 12} textAnchor="middle" className="fill-muted text-[10px]">
                  {i + 1}
                </text>
              </g>
            );
          })}
          <line x1={0} x2={SLOT * 10} y1={BASE} y2={BASE} className="stroke-white/20" />
        </svg>
      </div>
      <p className="text-sm text-muted">{average}</p>
      <table className="sr-only">
        <caption>Ratings per score</caption>
        <thead>
          <tr>
            <th scope="col">Score</th>
            <th scope="col">Ratings</th>
          </tr>
        </thead>
        <tbody>
          {bins.map((n, i) => (
            <tr key={i} data-rating-bin={i + 1} data-count={n}>
              <th scope="row">{i + 1}</th>
              <td>{n}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
