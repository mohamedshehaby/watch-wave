import React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import EstimateMark from "@/features/stats/EstimateMark";
import StatTile from "@/features/stats/StatTile";
import {
  computeHours,
  formatCount,
  hoursNotes,
  joinAnd,
  splitHours,
  type FetchPlan,
  type Hours,
  type NotCounted,
  type StatsRows,
} from "@/lib/stats";
import type { StatsDetails } from "@/lib/tmdb/statsDetails";

type Props = { rows: StatsRows; plan: FetchPlan; details: Promise<StatsDetails> };

// Optional section: a failure drops the tile (and its note), never the page. mapSettled drops failed lookups
// (warning once each) rather than throwing, so "nothing counted and something failed" is checked here: no tile
// rather than a false "0 h".
async function hoursFor({ rows, plan, details }: Props, warn: boolean): Promise<Hours | null> {
  try {
    const hours = computeHours(rows, plan, await details);
    return hours.minutes === 0 && hours.failedMovies + hours.failedEpisodes > 0 ? null : hours;
  } catch (error) {
    if (warn) console.warn("stats hours unavailable", error);
    return null;
  }
}

/**
 * The notes as sentences. `approx` explains the "~" (estimates, failed lookups); `line` holds every note, for
 * the muted line.
 */
export async function hoursNoteTexts(h: Hours): Promise<{ approx: string | null; line: string | null }> {
  const [t, locale] = await Promise.all([getTranslations("stats"), getLocale()]);
  const n = (value: number) => formatCount(value, locale);
  const list = (parts: (string | false)[]) => joinAnd(parts.filter((part): part is string => part !== false), locale);
  // "2 movies and 1 episode", and how many rows that is (English agrees the verb with it).
  const notCounted = ({ movies, episodes }: NotCounted) => ({
    count: movies + episodes,
    parts: list([
      movies > 0 && t("counts.movies", { count: movies, formatted: n(movies) }),
      episodes > 0 && t("counts.episodes", { count: episodes, formatted: n(episodes) }),
    ]),
  });

  const { estimate, failed, missing } = hoursNotes(h);
  const estimated =
    estimate &&
    t("hours.estimate", {
      count: estimate.episodes + estimate.movies,
      parts: list([
        estimate.episodes > 0 &&
          t("hours.estimatedEpisodes", {
            formatted: n(estimate.episodes),
            total: estimate.ofEpisodes,
            totalFormatted: n(estimate.ofEpisodes),
          }),
        estimate.movies > 0 &&
          t("hours.estimatedMovies", {
            formatted: n(estimate.movies),
            total: estimate.ofMovies,
            totalFormatted: n(estimate.ofMovies),
          }),
      ]),
    });
  const approx = [estimated, failed && t("hours.failed", notCounted(failed))].filter(Boolean).join(" ") || null;
  const line = [approx, missing && t("hours.missing", notCounted(missing))].filter(Boolean).join(" ") || null;
  return { approx, line };
}

export async function HoursTile(props: Props) {
  const hours = await hoursFor(props, true);
  if (!hours) return null;
  const { hours: whole, days } = splitHours(hours.minutes);
  const [{ approx }, t, locale] = await Promise.all([hoursNoteTexts(hours), getTranslations("stats.tiles"), getLocale()]);
  return (
    <StatTile
      stat="hours"
      value={whole}
      estimated={approx !== null}
      label={t("hours")}
      display={
        <>
          {approx && <EstimateMark note={approx} />}
          {t("hoursValue", { formatted: formatCount(whole, locale) })}
        </>
      }
    >
      {days !== null && (
        <span className="text-xs text-muted">{t("days", { count: days, formatted: formatCount(days, locale) })}</span>
      )}
    </StatTile>
  );
}

/**
 * The muted line under the tiles: the "~" explanation again as text (a tooltip is out of reach on touch),
 * then the rows TMDB had no runtime for.
 */
export async function HoursNote(props: Props) {
  const hours = await hoursFor(props, false);
  const line = hours && (await hoursNoteTexts(hours)).line;
  return line ? <p className="text-sm text-muted">{line}</p> : null;
}
