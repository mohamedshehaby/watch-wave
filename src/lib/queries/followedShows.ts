import db from "@/lib/db";
import { watchedKey } from "@/lib/upcoming";

// The reads behind /upcoming and the calendar feed, for a user id the caller has already resolved (from the
// session in src/lib/actions/upcoming.ts, from a feed token in /cal/[token]). Deliberately not a "use
// server" file: a callable action must never take a user id from the client.

/**
 * Series the user follows: any with a watched episode, a watch status (watchlist or watched) or a
 * favorite, most recent activity first, at most `take`. Each source reads at most that many rows, which is
 * enough: a show in the overall top `take` is in the top `take` of the source that dates it.
 */
export async function followedShowIds(userId: string, take: number): Promise<number[]> {
  const tv = { userId, mediaType: "tv" };
  const [watches, statuses, favorites] = await Promise.all([
    // One grouped row per show in SQL, not every EpisodeWatch row (getLastWatchedPerShow reads them all).
    db.episodeWatch.groupBy({
      by: ["showId"],
      where: { userId },
      _max: { watchedAt: true },
      orderBy: { _max: { watchedAt: "desc" } },
      take,
    }),
    db.watchStatus.findMany({
      where: tv,
      select: { tmdbId: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    db.favorite.findMany({
      where: tv,
      select: { tmdbId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take,
    }),
  ]);

  const latest = new Map<number, number>();
  const touch = (id: number, at: Date | null) => latest.set(id, Math.max(latest.get(id) ?? 0, at?.getTime() ?? 0));
  watches.forEach((w) => touch(w.showId, w._max.watchedAt));
  statuses.forEach((s) => touch(s.tmdbId, s.updatedAt));
  favorites.forEach((f) => touch(f.tmdbId, f.createdAt));
  return Array.from(latest)
    .sort(([a, at], [b, bt]) => bt - at || a - b)
    .slice(0, take)
    .map(([id]) => id);
}

/** `showId:season:episode` for every episode of these shows the user has watched. */
export async function watchedEpisodeKeys(userId: string, showIds: number[]): Promise<string[]> {
  if (showIds.length === 0) return [];
  // ponytail: reads every watched episode of up to MAX_SHOWS shows (the home row already reads all of a
  // user's EpisodeWatch rows); ask for only the candidate episodes if a heavy account makes this slow.
  const rows = await db.episodeWatch.findMany({
    where: { userId, showId: { in: showIds } },
    select: { showId: true, seasonNumber: true, episodeNumber: true },
  });
  return rows.map((r) => watchedKey(r.showId, r.seasonNumber, r.episodeNumber));
}

/**
 * Which of these episodes the user has watched, as `showId:season:episode` keys. Bounded by the number of
 * candidates, whatever the user has ticked: the read the anonymous calendar feed makes.
 */
export async function watchedAmong(
  userId: string,
  episodes: { showId: number; seasonNumber: number; episodeNumber: number }[],
): Promise<string[]> {
  // Whole numbers only: Prisma reads an `undefined` field as "no filter", which would match every watched
  // episode of that show.
  const candidates = episodes
    .map(({ showId, seasonNumber, episodeNumber }) => ({ showId, seasonNumber, episodeNumber }))
    .filter((e) => Object.values(e).every(Number.isInteger));
  if (candidates.length === 0) return [];
  const rows = await db.episodeWatch.findMany({
    where: { userId, OR: candidates },
    select: { showId: true, seasonNumber: true, episodeNumber: true },
    take: candidates.length,
  });
  return rows.map((r) => watchedKey(r.showId, r.seasonNumber, r.episodeNumber));
}
