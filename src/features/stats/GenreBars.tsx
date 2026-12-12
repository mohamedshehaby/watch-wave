import React from "react";
import { useLocale, useTranslations } from "next-intl";
import { GENRE_CHART_MIN, formatCount } from "@/lib/stats";

type Genre = { name: string; count: number; other?: boolean };

/** Titles per genre as horizontal bars, ranked; below GENRE_CHART_MIN titles the numbers as text. */
export default function GenreBars({ genres, titles }: { genres: Genre[]; titles: number }) {
  const t = useTranslations("stats");
  const locale = useLocale();
  const n = (value: number) => formatCount(value, locale);
  // Genre names come from TMDB in the page's language; only the folded last row is our own word.
  const label = (g: Genre) => (g.other ? t("genres.other") : g.name);

  if (titles < GENRE_CHART_MIN) {
    return (
      <p className="text-white/80">
        {genres
          .map((g) => t("genres.textItem", { name: label(g), formatted: n(g.count) }))
          .join(t("listSeparator"))}
      </p>
    );
  }

  const max = Math.max(...genres.map((g) => g.count));
  const named = genres.slice(0, 3).map((g) => t("genres.summaryItem", { name: label(g), formatted: n(g.count) }));
  const more = genres.length - named.length;
  const summary = t("genres.summary", { list: named.join(t("listSeparator")), more, moreFormatted: n(more) });

  return (
    <>
      {/* role="img" makes the bars one picture for assistive tech; the table below carries the numbers. */}
      <div role="img" aria-label={summary}>
        {/* A chart keeps its direction in every language: labels, then bars growing to the right. */}
        <ul dir="ltr" className="flex flex-col gap-2">
          {genres.map((g) => (
            <li
              key={g.name}
              title={t("genres.barTitle", { name: label(g), count: g.count, formatted: n(g.count) })}
              className="grid grid-cols-[7rem_1fr] items-center gap-3 text-sm"
            >
              <span dir="auto" className="truncate text-white/80">
                {label(g)}
              </span>
              <span className="flex items-center gap-2">
                {/* Bars scale into the width left after the value label, so the longest one still fits. */}
                <span
                  className="h-4 min-w-[2px] rounded-r-[4px] bg-accent"
                  style={{ width: `calc((100% - 3rem) * ${g.count / max})` }}
                />
                <span className="tabular-nums text-white">{n(g.count)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <table className="sr-only">
        <caption>{t("genres.caption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("genres.genre")}</th>
            <th scope="col">{t("genres.titles")}</th>
          </tr>
        </thead>
        <tbody>
          {genres.map((g) => (
            <tr key={g.name}>
              <th scope="row">{label(g)}</th>
              <td>{g.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
