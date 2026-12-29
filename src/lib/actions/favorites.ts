"use server";

import { z } from "zod";
import { toLocale } from "@/i18n/href";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { parseLibraryFind, type LibraryFind } from "@/lib/libraryFind";
import { posterPathSchema, takeSchema, titleSchema } from "@/lib/librarySchemas";
import { isRaw, rawRows, typeWhere } from "@/lib/queries/libraryRows";
import { rememberTitleNames } from "@/lib/titleNames";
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
  rememberTitleNames([parsed]);
  return { isFavorite: true };
}

/** Every favorite `find` matches, newest first by default; `take` only bounds the home page's read. */
export async function getFavorites(take?: number, find: LibraryFind = {}, locale?: string): Promise<Favorite[]> {
  const safeTake = takeSchema.optional().parse(take);
  const safeFind = parseLibraryFind(find);
  const userId = await currentUserId();
  if (!userId) return [];
  if (isRaw(safeFind)) {
    const dir = safeFind.sort === "oldest" ? "asc" : "desc";
    return rawRows<Favorite>(
      Prisma.sql`"Favorite" r WHERE r."userId" = ${userId}`,
      safeFind,
      toLocale(locale),
      [{ createdAt: dir }, { id: dir }],
      { take: safeTake },
    );
  }
  return db.favorite.findMany({
    where: { userId, ...typeWhere(safeFind.type) },
    orderBy: safeFind.sort === "oldest" ? [{ createdAt: "asc" }, { id: "asc" }] : { createdAt: "desc" },
    take: safeTake,
  });
}
