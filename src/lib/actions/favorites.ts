"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { posterPathSchema, titleSchema } from "@/lib/librarySchemas";
import type { Favorite } from "@prisma/client";

const toggleFavoriteSchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.number().int().positive(),
  title: titleSchema,
  posterPath: posterPathSchema,
});

export interface ToggleFavoriteInput {
  mediaType: "movie" | "tv";
  tmdbId: number;
  title: string;
  posterPath: string | null;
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

export async function getFavorites(take?: number): Promise<Favorite[]> {
  const userId = await currentUserId();
  if (!userId) return [];
  return db.favorite.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
  });
}

export async function getFavoriteKeys(): Promise<string[]> {
  const favorites = await getFavorites();
  return favorites.map((favorite) => `${favorite.mediaType}:${favorite.tmdbId}`);
}
