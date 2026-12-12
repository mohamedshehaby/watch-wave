import React from "react";
import { useLocale, useTranslations } from "next-intl";
import { MONTH_CHART_MIN, formatCount, joinAnd, monthName } from "@/lib/stats";

type Month = { episodes: number; movies: number };

// Episodes take the accent; movies a lighter tint of it, checked with the dataviz palette
// validator against the page background for contrast and colour-vision separation
// (--chart-movies in globals.css: #da8378 on the dark page, #8a3324 on the light one).
const EPISODES = "var(--accent)";
const MOVIES = "var(--chart-movies)";

/** Episodes and movies per month of one year, stacked; below MONTH_CHART_MIN active months a sentence. */
export default function MonthBars({ year, months }: { year: number; months: Month[] }) {
  const t = useTranslations("stats");
  const locale = useLocale();
  const n = (value: number) => formatCount(value, locale);
  const name = (month: number) => monthName(month, locale);
  // "12 episodes and 2 movies": whole count phrases, joined as a list.
  const describe = (m: Month) =>
    joinAnd(
      [
        m.episodes ? t("counts.episodes", { count: m.episodes, formatted: n(m.episodes) }) : "",
        m.movies ? t("counts.movies", { count: m.movies, formatted: n(m.movies) }) : "",
      ].filter(Boolean),
      locale,
    );
  const totals = months.map((m) => m.episodes + m.movies);
  const active = totals.filter((t) => t > 0).length;
  const max = Math.max(...totals);
  const busiest = totals.indexOf(max);

  if (active === 0) return null;
  if (active < MONTH_CHART_MIN) {
    return <p className="text-ink/80">{t("months.allIn", { month: name(busiest), counts: describe(months[busiest]) })}</p>;
  }

  const summary = t("months.summary", {
    year: String(year),
    active,
    activeFormatted: n(active),
    month: name(busiest),
    counts: describe(months[busiest]),
  });

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <ul aria-label={t("months.legend")} className="flex gap-4 text-sm text-ink/80">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: EPISODES }} />
          {t("months.episodes")}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: MOVIES }} />
          {t("months.movies")}
        </li>
      </ul>
      {/* Columns in CSS rather than SVG, so the labels keep their size at any width and a bar never
          grows past 24px. Each month's whole column is its hover target. The time axis reads January to
          December from the left in every language. */}
      <div role="img" aria-label={summary} dir="ltr">
        <div className="flex h-40 items-end border-b border-ink/20 pt-5">
          {months.map((m, i) => (
            <div
              key={i}
              title={
                totals[i]
                  ? t("months.barTitle", { month: name(i), counts: describe(m) })
                  : t("months.barTitleEmpty", { month: name(i) })
              }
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
                    <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs tabular-nums text-ink">
                      {totals[i]}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flex pt-1">
          {months.map((_, i) => (
            <span key={i} className="flex-1 text-center text-xs text-muted">
              {/* "Jan"; Arabic has no three-letter form and its full names do not fit twelve columns. */}
              {monthName(i, locale, locale === "ar" ? "narrow" : "short")}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>{t("months.caption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("months.month")}</th>
            <th scope="col">{t("months.episodes")}</th>
            <th scope="col">{t("months.movies")}</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m, i) => (
            <tr key={i}>
              <th scope="row">{name(i)}</th>
              <td>{m.episodes}</td>
              <td>{m.movies}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
