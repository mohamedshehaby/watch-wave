import React from "react";
import { useLocale, useTranslations } from "next-intl";
import { RATING_CHART_MIN, formatCount, joinAnd } from "@/lib/stats";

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
  const t = useTranslations("stats.ratings");
  const locale = useLocale();
  const fmt = (value: number) => formatCount(value, locale);
  const bin = (score: number, count: number) => t("bin", { score: String(score), count, formatted: fmt(count) });
  const average = t("average", { mean: mean?.toFixed(1) ?? "-", count: total, formatted: fmt(total) });

  // Both modes carry data-rating-bin / data-count so the signed-in harness reads a bin either way.
  if (total < RATING_CHART_MIN) {
    return (
      <div className="flex flex-col gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-white/80">
          {bins.map((n, i) =>
            n > 0 ? (
              <li key={i} data-rating-bin={i + 1} data-count={n}>
                {bin(i + 1, n)}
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
  const summary = t("summary", {
    modes: joinAnd(modes.map(String), locale),
    max,
    maxFormatted: fmt(max),
    tied: modes.length > 1 ? "yes" : "no",
    mean: mean?.toFixed(1) ?? "-",
    total,
    totalFormatted: fmt(total),
  });

  return (
    <div className="flex flex-col gap-2">
      <div role="img" aria-label={summary}>
        {/* The 1 to 10 axis reads from the left in every language. */}
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${SLOT * 10} ${BASE + AXIS}`}
          className="h-auto w-full max-w-sm [direction:ltr]"
        >
          {bins.map((n, i) => {
            const height = (n / max) * PLOT;
            const x = i * SLOT + (SLOT - BAR) / 2;
            return (
              <g key={i}>
                <title>{bin(i + 1, n)}</title>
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
        <caption>{t("caption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("score")}</th>
            <th scope="col">{t("ratings")}</th>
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
