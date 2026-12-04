import type { Episode, Season } from "@/lib/types";

export interface EpisodeRef {
  seasonNumber: number;
  episodeNumber: number;
}

export type AirableEpisode = Pick<Episode, "episodeNumber" | "airDate">;

/** Today's date as UTC `YYYY-MM-DD`, comparable with TMDB air dates. */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** An episode counts as aired once it has a date and that date is today or earlier. */
export function isAired(airDate: string | null, today: string): boolean {
  return !!airDate && airDate <= today;
}

/**
 * Episodes a bulk "mark watched" may include. Dated episodes follow their date. TMDB often omits dates
 * for old shows, so an undated episode counts as aired when a later-numbered one has aired, and a season
 * with no dated episodes counts as aired only when the season's own air date is today or earlier (an
 * announced season has a null or future date). An undated episode before only future ones stays unaired.
 */
export function airedEpisodes<T extends AirableEpisode>(
  episodes: T[],
  today: string,
  seasonAirDate: string | null,
): T[] {
  if (episodes.every((e) => !e.airDate)) return isAired(seasonAirDate, today) ? episodes : [];
  return episodes.filter((e) =>
    e.airDate
      ? isAired(e.airDate, today)
      : episodes.some((o) => o.episodeNumber > e.episodeNumber && isAired(o.airDate, today)),
  );
}

/** Smallest regular season after `after` that has episodes; season 0 is never returned. */
export function nextSeasonWithEpisodes(
  seasons: Pick<Season, "seasonNumber" | "episodeCount">[],
  after: number,
): number | null {
  const floor = Math.max(after, 0);
  const numbers = seasons
    .filter((s) => s.seasonNumber > floor && s.episodeCount > 0)
    .map((s) => s.seasonNumber);
  return numbers.length ? Math.min(...numbers) : null;
}

/**
 * First aired regular episode after `last`, found by number comparison (not list
 * position) so a removed or renumbered last-watched episode still resolves. Its air
 * date comes along for the "New episode" badge.
 */
export function nextEpisodeToWatch(
  last: EpisodeRef,
  seasons: { seasonNumber: number; episodes: AirableEpisode[] }[],
  today: string,
): (EpisodeRef & Pick<AirableEpisode, "airDate">) | null {
  const candidates = seasons
    .filter((season) => season.seasonNumber > 0)
    .flatMap((season) =>
      season.episodes
        .filter((e) => e.episodeNumber >= 1 && isAired(e.airDate, today))
        .map((e) => ({ seasonNumber: season.seasonNumber, episodeNumber: e.episodeNumber, airDate: e.airDate })),
    )
    .filter(
      (c) =>
        c.seasonNumber > last.seasonNumber ||
        (c.seasonNumber === last.seasonNumber && c.episodeNumber > last.episodeNumber),
    )
    .sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber);
  return candidates[0] ?? null;
}
