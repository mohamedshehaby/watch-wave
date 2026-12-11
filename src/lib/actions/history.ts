"use server";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import {
  HISTORY_DAYS,
  HISTORY_DAY_ROWS,
  HISTORY_MAX_PAGE,
  type HistoryDayCount,
  type HistoryShowRow,
  type HistoryTitleRow,
} from "@/lib/history";
import { STATS_YEAR_FLOOR, type StatsYear } from "@/lib/stats";

// 9998, not 9999: the period's upper bound is the next year's first day, and Postgres has no year 10000 date.
const yearSchema = z.union([z.literal("all"), z.number().int().min(STATS_YEAR_FLOOR).max(9998)]);
const pageSchema = z.number().int().min(1).catch(1).transform((page) => Math.min(page, HISTORY_MAX_PAGE));

export type HistoryPage = {
  counts: HistoryDayCount[];
  titles: HistoryTitleRow[];
  shows: HistoryShowRow[];
  /** Days with history in the period. */
  totalDays: number;
  /** The UTC year of the oldest entry of any period; null = no history at all. */
  oldest: number | null;
};

const EMPTY: HistoryPage = { counts: [], titles: [], shows: [], totalDays: 0, oldest: null };

// Timestamps are stored as UTC `timestamp`, so `::date` is the UTC day and a bound is a `YYYY-MM-DD` cast to
// date: no Date parameter, so the session's time zone never takes part.
const between = (column: Prisma.Sql, from: string, to: string) =>
  Prisma.sql`AND ${column} >= ${from}::date AND ${column} < ${to}::date`;

/**
 * One page of /history: `HISTORY_DAYS` day groups, newest first. Two steps, each answer bounded:
 * 1. the page's days (LIMIT/OFFSET over days grouped in the database, at most HISTORY_DAYS rows), the number
 *    of days and the oldest timestamps (one row each);
 * 2. inside those days only, at most HISTORY_DAY_ROWS watched titles and HISTORY_DAY_ROWS shows per day
 *    (`row_number()` per day); a show's episodes of one day are collapsed by GROUP BY, so "Mark season
 *    watched" is one row. At most HISTORY_DAYS * HISTORY_DAY_ROWS * 2 rows reach the server.
 * Read-only. Empty signed out.
 */
export async function getHistoryPage(page: number, year: StatsYear): Promise<HistoryPage> {
  const period = yearSchema.parse(year);
  const skip = (pageSchema.parse(page) - 1) * HISTORY_DAYS;
  const userId = await currentUserId();
  if (!userId) return EMPTY;

  const [from, to] = period === "all" ? ["0001-01-01", "9999-01-01"] : [`${period}-01-01`, `${period + 1}-01-01`];
  const watched = Prisma.sql`"WatchStatus" WHERE "userId" = ${userId} AND "status" = 'WATCHED'`;
  const episodes = Prisma.sql`"EpisodeWatch" WHERE "userId" = ${userId}`;
  const updatedAt = Prisma.sql`"updatedAt"`;
  const watchedAt = Prisma.sql`"watchedAt"`;

  const [counts, [{ total }], oldestTitle, oldestEpisode] = await Promise.all([
    db.$queryRaw<HistoryDayCount[]>`
      SELECT to_char("d", 'YYYY-MM-DD') AS "day", sum("titles")::int AS "titles", sum("shows")::int AS "shows"
      FROM (
        SELECT "updatedAt"::date AS "d", count(*) AS "titles", 0 AS "shows"
        FROM ${watched} ${between(updatedAt, from, to)} GROUP BY 1
        UNION ALL
        SELECT "watchedAt"::date, 0, count(DISTINCT "showId")
        FROM ${episodes} ${between(watchedAt, from, to)} GROUP BY 1
      ) "days"
      GROUP BY "d" ORDER BY "d" DESC
      LIMIT ${HISTORY_DAYS}::bigint OFFSET ${skip}::bigint`,
    db.$queryRaw<[{ total: number }]>`
      SELECT count(*)::int AS "total" FROM (
        SELECT "updatedAt"::date FROM ${watched} ${between(updatedAt, from, to)}
        UNION
        SELECT "watchedAt"::date FROM ${episodes} ${between(watchedAt, from, to)}
      ) "days"`,
    db.watchStatus.aggregate({ where: { userId, status: "WATCHED" }, _min: { updatedAt: true } }),
    db.episodeWatch.aggregate({ where: { userId }, _min: { watchedAt: true } }),
  ]);
  const years = [oldestTitle._min.updatedAt, oldestEpisode._min.watchedAt]
    .filter((d): d is Date => d != null)
    .map((d) => d.getUTCFullYear());
  const oldest = years.length ? Math.min(...years) : null;
  if (counts.length === 0) return { ...EMPTY, totalDays: total, oldest };

  // The page's days are consecutive among the days that have history, so one range covers exactly them.
  const first = counts[counts.length - 1].day;
  const last = counts[0].day;
  const inPage = (column: Prisma.Sql) =>
    Prisma.sql`AND ${column} >= ${first}::date AND ${column} < ${last}::date + 1`;

  const [titles, shows] = await Promise.all([
    db.$queryRaw<HistoryTitleRow[]>`
      SELECT "day", "mediaType", "tmdbId", "title", "posterPath", "at" FROM (
        SELECT to_char("updatedAt", 'YYYY-MM-DD') AS "day", "mediaType", "tmdbId", "title", "posterPath",
          "updatedAt" AS "at",
          row_number() OVER (PARTITION BY "updatedAt"::date ORDER BY "updatedAt" DESC, "id" DESC) AS "rn"
        FROM ${watched} ${inPage(updatedAt)}
      ) "t" WHERE "rn" <= ${HISTORY_DAY_ROWS}`,
    db.$queryRaw<HistoryShowRow[]>`
      SELECT "day", "showId", "episodes", "seasons", "season", "first", "last", "at" FROM (
        SELECT "g".*, row_number() OVER (PARTITION BY "day" ORDER BY "at" DESC, "showId") AS "rn" FROM (
          SELECT to_char("watchedAt"::date, 'YYYY-MM-DD') AS "day", "showId", count(*)::int AS "episodes",
            count(DISTINCT "seasonNumber")::int AS "seasons", min("seasonNumber") AS "season",
            min("episodeNumber") AS "first", max("episodeNumber") AS "last", max("watchedAt") AS "at"
          FROM ${episodes} ${inPage(watchedAt)}
          GROUP BY "showId", "watchedAt"::date
        ) "g"
      ) "s" WHERE "rn" <= ${HISTORY_DAY_ROWS}`,
  ]);
  return { counts, titles, shows, totalDays: total, oldest };
}
