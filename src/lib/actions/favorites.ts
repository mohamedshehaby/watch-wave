"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { parseLibraryFind, type LibraryFind } from "@/lib/libraryFind";
import { posterPathSchema, takeSchema, titleSchema } from "@/lib/librarySchemas";
import { findWhere, rowsByTitle } from "@/lib/queries/libraryRows";
import { Prisma, type Favorite } from "@prisma/client";

const toggleFavoriteSchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.number().int().positive(),
  title: titleSchema,
  posterPath: posterPathSchema,
  want: z.boolean().optional(),
});

export interface ToggleFavoriteInput {
  mediaType: "movie" | "tv";
  tmdbId: number;
  title: string;
  posterPath: string | null;
  /**
   * The state the caller means to reach. The detail hero's heart can be clicked before the user's own state
   * has loaded; with `want` a favorite that is already there is kept, not removed. Omitted: a plain toggle.
   */
  want?: boolean;
}

export type ToggleFavoriteResult = { isFavorite: boolean } | { error: "unauthenticated" };

export async function toggleFavorite(input: ToggleFavoriteInput): Promise<ToggleFavoriteResult> {
  const parsed = toggleFavoriteSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  const existing = await db.favorite.findUnique({
    where: {
      userId_mediaType_tmdbId: {
        userId,
        mediaType: parsed.mediaType,
        tmdbId: parsed.tmdbId,
      },
    },
  });

  if (parsed.want !== undefined && parsed.want === Boolean(existing)) return { isFavorite: parsed.want };

  if (existing) {
    await db.favorite.delete({ where: { id: existing.id } });
    return { isFavorite: false };
  }

  await db.favorite.create({
    data: {
      userId,
      mediaType: parsed.mediaType,
      tmdbId: parsed.tmdbId,
      title: parsed.title,
      posterPath: parsed.posterPath,
    },
  });
  return { isFavorite: true };
}

/** Every favorite `find` matches, newest first by default; `take` only bounds the home page's read. */
export async function getFavorites(take?: number, find: LibraryFind = {}): Promise<Favorite[]> {
  const safeTake = takeSchema.optional().parse(take);
  const safeFind = parseLibraryFind(find);
  const userId = await currentUserId();
  if (!userId) return [];
  if (safeFind.sort === "title") {
    return rowsByTitle<Favorite>(Prisma.sql`"Favorite" WHERE "userId" = ${userId}`, safeFind, { take: safeTake });
  }
  return db.favorite.findMany({
    where: { userId, ...findWhere(safeFind) },
    orderBy: safeFind.sort === "oldest" ? [{ createdAt: "asc" }, { id: "asc" }] : { createdAt: "desc" },
    take: safeTake,
  });
}

const favoriteKeySchema = toggleFavoriteSchema.pick({ mediaType: true, tmdbId: true });

/** The detail hero's heart, read from the browser: the page itself is cached and the same for everyone. */
export async function isFavorite(mediaType: "movie" | "tv", tmdbId: number): Promise<boolean> {
  const key = favoriteKeySchema.parse({ mediaType, tmdbId });
  const userId = await currentUserId();
  if (!userId) return false;
  return (await db.favorite.count({ where: { userId, ...key } })) > 0;
}
