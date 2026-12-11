import { intlLocale } from "@/i18n/format";
import type { Locale } from "@/i18n/routing";
import type { EpisodeAiring, TvShowDetails } from "@/lib/types";
import { todayIso } from "@/lib/utils";

/** Followed series checked per visit, most recently active first. */
export const MAX_SHOWS = 60;
/** "Recently aired" reaches this many days back; "Later" ends this many days ahead. */
export const RECENT_DAYS = 7;
export const AHEAD_DAYS = 90;
/** A Continue Watching card's next episode counts as new for this many days after it airs. */
export const NEW_EPISODE_DAYS = 14;

export type FollowedShow = Pick<TvShowDetails, "id" | "title" | "posterPath" | "lastEpisode" | "nextEpisode">;

export interface UpcomingEpisode extends EpisodeAiring {
  showId: number;
  showTitle: string;
  posterPath: string | null;
  airDate: string;
}

export const watchedKey = (showId: number, seasonNumber: number, episodeNumber: number) =>
  `${showId}:${seasonNumber}:${episodeNumber}`;

/** `iso` moved by `days`, still a UTC `YYYY-MM-DD`. */
export const shift = (iso: string, days: number) => todayIso(new Date(Date.parse(iso) + days * 86_400_000));

const byDate = (dir: 1 | -1) => (a: UpcomingEpisode, b: UpcomingEpisode) =>
  dir * a.airDate.localeCompare(b.airDate) ||
  a.showTitle.localeCompare(b.showTitle) ||
  a.seasonNumber - b.seasonNumber ||
  a.episodeNumber - b.episodeNumber;

/**
 * Each show offers at most its last and next airing (approach A). The date alone picks the bucket, so a
 * cached "next" episode whose date has passed counts as aired. Undated and watched episodes are skipped.
 */
export function groupUpcoming(shows: FollowedShow[], watchedKeys: Set<string>, today: string) {
  const from = shift(today, -RECENT_DAYS);
  const weekEnd = shift(today, 6);
  const until = shift(today, AHEAD_DAYS);
  const recent: UpcomingEpisode[] = [];
  const thisWeek: UpcomingEpisode[] = [];
  const later: UpcomingEpisode[] = [];
  const seen = new Set<string>();
  for (const show of shows) {
    for (const e of [show.lastEpisode, show.nextEpisode]) {
      if (!e?.airDate) continue;
      const key = watchedKey(show.id, e.seasonNumber, e.episodeNumber);
      if (seen.has(key) || watchedKeys.has(key)) continue;
      seen.add(key);
      const item = { ...e, airDate: e.airDate, showId: show.id, showTitle: show.title, posterPath: show.posterPath };
      if (e.airDate < today) {
        if (e.airDate >= from) recent.push(item);
      } else if (e.airDate <= weekEnd) thisWeek.push(item);
      else if (e.airDate <= until) later.push(item);
    }
  }
  return { recent: recent.sort(byDate(-1)), thisWeek: thisWeek.sort(byDate(1)), later: later.sort(byDate(1)) };
}

/**
 * Dated before today (UTC), within the last NEW_EPISODE_DAYS, and after the (UTC) day of the user's last
 * watch of the show. Strictly before today: TMDB gives a date but no air time, so an episode dated today
 * may not be out yet in a viewer's evening west of UTC.
 */
export function isNewEpisode(airDate: string | null, lastWatchedAt: Date, today: string): boolean {
  if (!airDate || airDate >= today) return false;
  return airDate >= shift(today, -NEW_EPISODE_DAYS) && airDate > todayIso(lastWatchedAt);
}

/**
 * "Fri, Dec 6" ("الجمعة، 6 ديسمبر" in Arabic), always absolute: "Today"/"Tomorrow" by UTC date would be wrong all evening west of UTC.
 * Formatted in UTC so the date never shows as the day before.
 */
export function airDateLabel(airDate: string, locale: Locale): string {
  return new Date(airDate).toLocaleDateString(intlLocale(locale), {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  });
}
