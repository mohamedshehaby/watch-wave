"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import type { LibraryMedia, MediaType, Unauthenticated } from "@/lib/types";
import type { Rating } from "@prisma/client";

const setRatingSchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.number().int().positive(),
  title: z.string().min(1).max(300),
  posterPath: z.string().regex(/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|svg)$/).nullable(),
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
  return { value };
}

export async function getRating(mediaType: MediaType, tmdbId: number): Promise<number | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const row = await db.rating.findUnique({
    where: { userId_mediaType_tmdbId: { userId, mediaType, tmdbId } },
    select: { value: true },
  });
  return row?.value ?? null;
}

export async function getRatings(): Promise<Rating[]> {
  const userId = await currentUserId();
  if (!userId) return [];
  return db.rating.findMany({ where: { userId }, orderBy: { updatedAt: "desc" } });
}

export async function getRatingMap(): Promise<Record<string, number>> {
  const rows = await getRatings();
  return Object.fromEntries(rows.map((r) => [`${r.mediaType}:${r.tmdbId}`, r.value]));
}
