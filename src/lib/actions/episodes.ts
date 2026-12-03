"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import type { Unauthenticated } from "@/lib/types";

const id = z.number().int().min(1);
const episodeSchema = z.object({
  showId: id,
  seasonNumber: id,
  episodeNumber: id,
  watched: z.boolean(),
});
const seasonSchema = z.object({
  showId: id,
  seasonNumber: id,
  episodeNumbers: z.array(id).max(500),
  watched: z.boolean(),
});
const unauthenticated: Unauthenticated = { error: "unauthenticated" };

export async function setEpisodeWatched(input: {
  showId: number;
  seasonNumber: number;
  episodeNumber: number;
  watched: boolean;
}): Promise<{ watched: boolean } | Unauthenticated> {
  const { watched, ...key } = episodeSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return unauthenticated;

  if (watched) {
    await db.episodeWatch.createMany({
      data: [{ userId, ...key, watchedAt: new Date() }],
      skipDuplicates: true,
    });
  } else {
    await db.episodeWatch.deleteMany({ where: { userId, ...key } });
  }
  return { watched };
}

export async function setSeasonWatched(input: {
  showId: number;
  seasonNumber: number;
  episodeNumbers: number[];
  watched: boolean;
}): Promise<{ count: number } | Unauthenticated> {
  const { watched, episodeNumbers, showId, seasonNumber } = seasonSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return unauthenticated;
  if (episodeNumbers.length === 0) return { count: 0 };

  const where = { userId, showId, seasonNumber, episodeNumber: { in: episodeNumbers } };
  if (!watched) {
    const { count } = await db.episodeWatch.deleteMany({ where });
    return { count };
  }

  // One shared timestamp; bumping already-watched rows to it makes the tie rule in
  // getLastWatchedPerShow pick the season's last episode.
  const watchedAt = new Date();
  const [created] = await db.$transaction([
    db.episodeWatch.createMany({
      data: episodeNumbers.map((episodeNumber) => ({ userId, showId, seasonNumber, episodeNumber, watchedAt })),
      skipDuplicates: true,
    }),
    db.episodeWatch.updateMany({ where, data: { watchedAt } }),
  ]);
  return { count: created.count };
}

export async function getWatchedEpisodes(
  showId: number,
): Promise<{ seasonNumber: number; episodeNumber: number }[]> {
  const parsed = id.parse(showId);
  const userId = await currentUserId();
  if (!userId) return [];
  return db.episodeWatch.findMany({
    where: { userId, showId: parsed },
    select: { seasonNumber: true, episodeNumber: true },
    orderBy: [{ seasonNumber: "asc" }, { episodeNumber: "asc" }],
  });
}

export async function getLastWatchedPerShow(
  limit: number,
): Promise<{ showId: number; seasonNumber: number; episodeNumber: number; watchedAt: Date }[]> {
  if (!Number.isInteger(limit) || limit < 1) return [];
  const userId = await currentUserId();
  if (!userId) return [];
  // ponytail: reads every EpisodeWatch row of the user and reduces in JS (Prisma's
  // `distinct` does the same in memory). Move to a DISTINCT ON raw query if one
  // account ever holds tens of thousands of rows.
  const rows = await db.episodeWatch.findMany({
    where: { userId },
    select: { showId: true, seasonNumber: true, episodeNumber: true, watchedAt: true },
  });
  rows.sort(
    (a, b) =>
      b.watchedAt.getTime() - a.watchedAt.getTime() ||
      b.seasonNumber - a.seasonNumber ||
      b.episodeNumber - a.episodeNumber ||
      a.showId - b.showId,
  );
  const seen = new Set<number>();
  return rows.filter((r) => !seen.has(r.showId) && seen.add(r.showId)).slice(0, limit);
}
