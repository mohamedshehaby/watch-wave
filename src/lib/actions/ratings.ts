"use server";

import { z } from "zod";
import { toLocale } from "@/i18n/href";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { RATED_SORTS, parseLibraryFind, type LibraryFind, type LibrarySort } from "@/lib/libraryFind";
import { INT4_MAX, posterPathSchema, takeSchema, titleSchema } from "@/lib/librarySchemas";
import { isRaw, rawCount, rawRows, typeWhere } from "@/lib/queries/libraryRows";
import { rememberTitleNames } from "@/lib/titleNames";
import type { LibraryMedia, Unauthenticated } from "@/lib/types";
import { Prisma, type Rating } from "@prisma/client";

const PAGE_SIZE = 20;
const pageSchema = z.number().int().min(1).catch(1);

// Every order but title's, which rawRows does. Equal ratings list the newest first either way.
const RATING_ORDER = {
  added: [{ updatedAt: "desc" }, { id: "desc" }],
  oldest: [{ updatedAt: "asc" }, { id: "asc" }],
  rating: [{ value: "desc" }, { updatedAt: "desc" }, { id: "desc" }],
  "rating-asc": [{ value: "asc" }, { updatedAt: "desc" }, { id: "desc" }],
} satisfies Record<Exclude<LibrarySort, "title">, Prisma.RatingOrderByWithRelationInput[]>;

const setRatingSchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.number().int().positive().max(INT4_MAX),
  title: titleSchema,
  posterPath: posterPathSchema,
  value: z.number().int().min(1).max(10).nullable(),
});

export async function setRating(
  input: LibraryMedia & { value: number | null },
): Promise<{ value: number | null } | Unauthenticated> {
  const { value, ...media } = setRatingSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  if (value === null) {
    await db.rating.deleteMany({
      where: { userId, mediaType: media.mediaType, tmdbId: media.tmdbId },
    });
    return { value: null };
  }

  await db.rating.upsert({
    where: {
      userId_mediaType_tmdbId: { userId, mediaType: media.mediaType, tmdbId: media.tmdbId },
    },
    create: { userId, ...media, value },
    update: { value, title: media.title, posterPath: media.posterPath },
  });
  rememberTitleNames([media]);
  return { value };
}

/** One page of the Rated tab, newest first by default, plus how many ratings `find` matches (all, without one). */
export async function getRatingsPage(
  page: number,
  find: LibraryFind = {},
  locale?: string,
): Promise<{ items: Rating[]; total: number; pageSize: number }> {
  const safePage = pageSchema.parse(page);
  const safeFind = parseLibraryFind(find, RATED_SORTS);
  const userId = await currentUserId();
  if (!userId) return { items: [], total: 0, pageSize: PAGE_SIZE };

  const where = { userId, ...typeWhere(safeFind.type) };
  const from = Prisma.sql`"Rating" r WHERE r."userId" = ${userId}`;
  const slice = { skip: (safePage - 1) * PAGE_SIZE, take: PAGE_SIZE };
  const orderBy = RATING_ORDER[safeFind.sort === "title" ? "added" : (safeFind.sort ?? "added")];
  const [items, total] = await Promise.all([
    isRaw(safeFind)
      ? rawRows<Rating>(from, safeFind, toLocale(locale), orderBy, slice)
      : db.rating.findMany({ where, orderBy, ...slice }),
    safeFind.q ? rawCount(from, safeFind) : db.rating.count({ where }),
  ]);
  return { items, total, pageSize: PAGE_SIZE };
}

export async function getRatingMap(): Promise<Record<string, number>> {
  const userId = await currentUserId();
  if (!userId) return {};
  const rows = await db.rating.findMany({
    where: { userId },
    select: { mediaType: true, tmdbId: true, value: true },
  });
  return Object.fromEntries(rows.map((r) => [`${r.mediaType}:${r.tmdbId}`, r.value]));
}

/** The newest `take` ratings of at least 8: all the home page's "Because you liked" seed picker reads. */
export async function getRatingSeeds(take: number) {
  const safeTake = takeSchema.parse(take);
  const userId = await currentUserId();
  if (!userId) return [];
  return db.rating.findMany({
    where: { userId, value: { gte: 8 } },
    orderBy: { updatedAt: "desc" },
    take: safeTake,
    select: { mediaType: true, tmdbId: true, title: true, value: true },
  });
}
