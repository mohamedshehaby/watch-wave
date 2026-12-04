"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { MAX_SHOWS, watchedKey } from "@/lib/upcoming";

const showIdsSchema = z.array(z.number().int().min(1)).max(MAX_SHOWS);

/**
 * Series the user follows: any with a watched episode, a watch status (watchlist or watched) or a
 * favorite, most recent activity first, at most `limit` (never more than MAX_SHOWS + 1, the one extra
 * that tells the page it was capped). Each source reads at most that many rows, which is enough: a show
 * in the overall top `limit` is in the top `limit` of the source that dates it.
 */
export async function getFollowedShowIds(limit: number): Promise<number[]> {
  if (!Number.isInteger(limit) || limit < 1) return [];
  const userId = await currentUserId();
  if (!userId) return [];
  const take = Math.min(limit, MAX_SHOWS + 1);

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
export async function getWatchedEpisodeKeys(showIds: number[]): Promise<string[]> {
  const ids = showIdsSchema.parse(showIds);
  if (ids.length === 0) return [];
  const userId = await currentUserId();
  if (!userId) return [];
  // ponytail: reads every watched episode of up to MAX_SHOWS shows (the home row already reads all of a
  // user's EpisodeWatch rows); ask for only the candidate episodes if a heavy account makes this slow.
  const rows = await db.episodeWatch.findMany({
    where: { userId, showId: { in: ids } },
    select: { showId: true, seasonNumber: true, episodeNumber: true },
  });
  return rows.map((r) => watchedKey(r.showId, r.seasonNumber, r.episodeNumber));
}
