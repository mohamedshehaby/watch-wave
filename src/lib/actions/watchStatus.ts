"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { parseLibraryFind, type LibraryFind } from "@/lib/libraryFind";
import { posterPathSchema, titleSchema } from "@/lib/librarySchemas";
import { findWhere, rowsByTitle } from "@/lib/queries/libraryRows";
import { SEEN_KEYS_MAX, type SeenKeys } from "@/lib/seenKeys";
import { SERVICES_SCAN_MAX } from "@/lib/whereToWatch";
import type { LibraryMedia, MediaType, Unauthenticated, WatchStateValue } from "@/lib/types";
import { Prisma, type WatchState, type WatchStatus } from "@prisma/client";

const PAGE_SIZE = 20;

// Both directions are named so the mapping is never inferred from casing.
const TO_DB = { watchlist: "WATCHLIST", watched: "WATCHED" } as const satisfies Record<WatchStateValue, WatchState>;
const FROM_DB = { WATCHLIST: "watchlist", WATCHED: "watched" } as const satisfies Record<WatchState, WatchStateValue>;

const mediaTypeSchema = z.enum(["movie", "tv"]);
const tmdbIdSchema = z.number().int().positive();
const statusSchema = z.enum(["watchlist", "watched"]);
const setSchema = z.object({
  mediaType: mediaTypeSchema,
  tmdbId: tmdbIdSchema,
  title: titleSchema,
  posterPath: posterPathSchema,
  status: statusSchema.nullable(),
});
const pageSchema = z.number().int().min(1).catch(1);
// Callable from any client, so never more than the services scan needs.
const headSchema = z.number().int().min(1).max(SERVICES_SCAN_MAX).catch(SERVICES_SCAN_MAX);

/** One slice of a tab, in the order `find` asks for; newest first by default. */
function statusRows(userId: string, state: WatchState, find: LibraryFind, slice: { take: number; skip?: number }) {
  if (find.sort === "title") {
    const from = Prisma.sql`"WatchStatus" WHERE "userId" = ${userId} AND "status" = ${state}::"WatchState"`;
    return rowsByTitle<WatchStatus>(from, find, slice);
  }
  const dir = find.sort === "oldest" ? "asc" : "desc";
  return db.watchStatus.findMany({
    where: { userId, status: state, ...findWhere(find) },
    orderBy: [{ updatedAt: dir }, { id: dir }],
    ...slice,
  });
}

export async function setWatchStatus(
  input: LibraryMedia & { status: WatchStateValue | null },
): Promise<{ status: WatchStateValue | null } | Unauthenticated> {
  const { status, ...media } = setSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  if (status === null) {
    await db.watchStatus.deleteMany({
      where: { userId, mediaType: media.mediaType, tmdbId: media.tmdbId },
    });
    return { status: null };
  }

  await db.watchStatus.upsert({
    where: { userId_mediaType_tmdbId: { userId, mediaType: media.mediaType, tmdbId: media.tmdbId } },
    create: { userId, ...media, status: TO_DB[status] },
    update: { status: TO_DB[status], title: media.title, posterPath: media.posterPath },
  });
  return { status };
}

export async function getWatchStatus(mediaType: MediaType, tmdbId: number): Promise<WatchStateValue | null> {
  const type = mediaTypeSchema.parse(mediaType);
  const id = tmdbIdSchema.parse(tmdbId);
  const userId = await currentUserId();
  if (!userId) return null;

  const row = await db.watchStatus.findUnique({
    where: { userId_mediaType_tmdbId: { userId, mediaType: type, tmdbId: id } },
    select: { status: true },
  });
  return row ? FROM_DB[row.status] : null;
}

export async function getWatchStatusPage(
  status: WatchStateValue,
  page: number,
  find: LibraryFind = {},
): Promise<{ items: WatchStatus[]; total: number; pageSize: number }> {
  const state = TO_DB[statusSchema.parse(status)];
  const safePage = pageSchema.parse(page);
  const safeFind = parseLibraryFind(find);
  const userId = await currentUserId();
  if (!userId) return { items: [], total: 0, pageSize: PAGE_SIZE };

  const [items, total] = await Promise.all([
    statusRows(userId, state, safeFind, { skip: (safePage - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.watchStatus.count({ where: { userId, status: state, ...findWhere(safeFind) } }),
  ]);
  return { items, total, pageSize: PAGE_SIZE };
}

/** The first `take` Watchlist rows in getWatchStatusPage's order: what "On my services" scans. */
export async function getWatchlistHead(take: number, find: LibraryFind = {}): Promise<WatchStatus[]> {
  const safeTake = headSchema.parse(take);
  const safeFind = parseLibraryFind(find);
  const userId = await currentUserId();
  if (!userId) return [];

  return statusRows(userId, TO_DB.watchlist, safeFind, { take: safeTake });
}

export async function getWatchStatusCounts(): Promise<{ watchlist: number; watched: number }> {
  const userId = await currentUserId();
  if (!userId) return { watchlist: 0, watched: 0 };

  const [watchlist, watched] = await Promise.all([
    db.watchStatus.count({ where: { userId, status: TO_DB.watchlist } }),
    db.watchStatus.count({ where: { userId, status: TO_DB.watched } }),
  ]);
  return { watchlist, watched };
}

export async function getWatchedKeys(): Promise<string[]> {
  const userId = await currentUserId();
  if (!userId) return [];

  const rows = await db.watchStatus.findMany({
    where: { userId, status: TO_DB.watched },
    select: { mediaType: true, tmdbId: true },
  });
  return rows.map((row) => `${row.mediaType}:${row.tmdbId}`);
}

/**
 * Every browse card's "Watched" / "On your watchlist" mark reads this once per page, from the client.
 * Keys only, the newest SEEN_KEYS_MAX per status (each query walks the [userId, status, updatedAt] index).
 */
export async function getSeenKeys(): Promise<SeenKeys> {
  const userId = await currentUserId();
  if (!userId) return { watched: [], watchlist: [] };

  const keys = async (status: WatchState) => {
    const rows = await db.watchStatus.findMany({
      where: { userId, status },
      orderBy: { updatedAt: "desc" },
      take: SEEN_KEYS_MAX,
      select: { mediaType: true, tmdbId: true },
    });
    return rows.map((row) => `${row.mediaType}:${row.tmdbId}`);
  };
  const [watched, watchlist] = await Promise.all([keys(TO_DB.watched), keys(TO_DB.watchlist)]);
  return { watched, watchlist };
}
