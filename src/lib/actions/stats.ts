"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { periodRange, STATS_YEAR_FLOOR, TOP_RATED, TOP_RATED_MIN, type StatsRows, type StatsYear } from "@/lib/stats";

const yearSchema = z.union([z.literal("all"), z.number().int().min(STATS_YEAR_FLOOR).max(9999)]);

/**
 * One period's rows for /stats: narrow selects. Ratings are read twice: every value for the histogram,
 * title and poster only for the newest TOP_RATED of TOP_RATED_MIN or more. Empty signed out.
 */
export async function getStatsRows(year: StatsYear): Promise<StatsRows> {
  const range = periodRange(yearSchema.parse(year));
  const userId = await currentUserId();
  if (!userId) return { watched: [], episodes: [], ratings: [], topRated: [], favorites: 0 };

  const [watched, episodes, ratings, topRated, favorites] = await Promise.all([
    db.watchStatus.findMany({
      where: { userId, status: "WATCHED", updatedAt: range },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: { mediaType: true, tmdbId: true, updatedAt: true },
    }),
    db.episodeWatch.findMany({
      where: { userId, watchedAt: range },
      select: { showId: true, seasonNumber: true, episodeNumber: true, watchedAt: true },
    }),
    db.rating.findMany({ where: { userId, updatedAt: range }, select: { value: true } }),
    db.rating.findMany({
      where: { userId, updatedAt: range, value: { gte: TOP_RATED_MIN } },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: TOP_RATED,
      select: { mediaType: true, tmdbId: true, title: true, posterPath: true, value: true },
    }),
    db.favorite.count({ where: { userId, createdAt: range } }),
  ]);
  return { watched, episodes, ratings: ratings.map((r) => r.value), topRated, favorites };
}

/** The UTC year of the oldest stats-bearing row, or null for an empty library (or signed out). */
export async function getStatsYearRange(): Promise<{ oldest: number | null }> {
  const userId = await currentUserId();
  if (!userId) return { oldest: null };

  const [watched, episodes, ratings, favorites] = await Promise.all([
    db.watchStatus.aggregate({ where: { userId, status: "WATCHED" }, _min: { updatedAt: true } }),
    db.episodeWatch.aggregate({ where: { userId }, _min: { watchedAt: true } }),
    db.rating.aggregate({ where: { userId }, _min: { updatedAt: true } }),
    db.favorite.aggregate({ where: { userId }, _min: { createdAt: true } }),
  ]);
  const years = [watched._min.updatedAt, episodes._min.watchedAt, ratings._min.updatedAt, favorites._min.createdAt]
    .filter((d): d is Date => d != null)
    .map((d) => d.getUTCFullYear());
  return { oldest: years.length ? Math.min(...years) : null };
}
