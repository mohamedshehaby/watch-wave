import React from "react";
import { MONTH_CHART_MIN, MONTH_NAMES, joinAnd, plural } from "@/lib/stats";

type Month = { episodes: number; movies: number };

// Episodes take the accent; movies a lighter tint of it, checked with the dataviz palette
// validator against the page background (#18181b) for contrast and colour-vision separation.
const EPISODES = "var(--accent)";
const MOVIES = "#da8378";

const describe = (m: Month) =>
  joinAnd([m.episodes ? plural(m.episodes, "episode") : "", m.movies ? plural(m.movies, "movie") : ""].filter(Boolean));

/** Episodes and movies per month of one year, stacked; below MONTH_CHART_MIN active months a sentence. */
export default function MonthBars({ year, months }: { year: number; months: Month[] }) {
  const totals = months.map((m) => m.episodes + m.movies);
  const active = totals.filter((t) => t > 0).length;
  const max = Math.max(...totals);
  const busiest = totals.indexOf(max);

  if (active === 0) return null;
  if (active < MONTH_CHART_MIN) {
    return <p className="text-white/80">{`All in ${MONTH_NAMES[busiest]}: ${describe(months[busiest])}.`}</p>;
  }

  const summary = `Episodes and movies marked in ${year} by month: ${plural(active, "active month")}, busiest ${
    MONTH_NAMES[busiest]
  } with ${describe(months[busiest])}.`;

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <ul aria-label="Legend" className="flex gap-4 text-sm text-white/80">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: EPISODES }} />
          Episodes
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: MOVIES }} />
          Movies
        </li>
      </ul>
      {/* Columns in CSS rather than SVG, so the labels keep their size at any width and a bar never
          grows past 24px. Each month's whole column is its hover target. */}
      <div role="img" aria-label={summary}>
        <div className="flex h-40 items-end border-b border-white/20 pt-5">
          {months.map((m, i) => (
            <div
              key={MONTH_NAMES[i]}
              title={`${MONTH_NAMES[i]}: ${totals[i] ? describe(m) : "nothing"}`}
              className="flex h-full flex-1 items-end justify-center px-px"
            >
              {totals[i] > 0 && (
                // Bottom-up: episodes, a 2px gap, then movies; only the top segment is rounded.
                <div
                  className="relative flex w-full max-w-6 flex-col-reverse gap-0.5"
                  style={{ height: `${(totals[i] / max) * 100}%` }}
                >
                  {m.episodes > 0 && (
                    <div
                      className={m.movies ? "min-h-[2px]" : "min-h-[2px] rounded-t-[4px]"}
                      style={{ flex: `${m.episodes} 1 0`, background: EPISODES }}
                    />
                  )}
                  {m.movies > 0 && (
                    <div className="min-h-[2px] rounded-t-[4px]" style={{ flex: `${m.movies} 1 0`, background: MOVIES }} />
                  )}
                  {i === busiest && (
                    <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs tabular-nums text-white">
                      {totals[i]}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flex pt-1">
          {MONTH_NAMES.map((name) => (
            <span key={name} className="flex-1 text-center text-xs text-muted">
              {name.slice(0, 3)}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>Episodes and movies per month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Episodes</th>
            <th scope="col">Movies</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m, i) => (
            <tr key={MONTH_NAMES[i]}>
              <th scope="row">{MONTH_NAMES[i]}</th>
              <td>{m.episodes}</td>
              <td>{m.movies}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
