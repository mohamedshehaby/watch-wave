"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import { logFailure } from "@/lib/authEmails";
import { allowEpisodeWrite } from "@/lib/authTokens";
import db from "@/lib/db";
import { INT4_MAX } from "@/lib/librarySchemas";
import type { Unauthenticated } from "@/lib/types";

// The only upper bound is Postgres `integer`: TMDB numbers some seasons by year and a daily show's episodes
// past 15,000 (Guiding Light, 875). The 500-entry array cap and the throttle bound the volume.
const id = z.number().int().min(1).max(INT4_MAX);
const number = id;
const episodeSchema = z.object({
  showId: id,
  seasonNumber: number,
  episodeNumber: number,
  watched: z.boolean(),
});
const seasonSchema = z.object({
  showId: id,
  seasonNumber: number,
  episodeNumbers: z.array(number).max(500),
  watched: z.boolean(),
});
const unauthenticated: Unauthenticated = { error: "unauthenticated" };

/**
 * Only a write that adds rows is counted (un-ticking deletes, so it can always be done). Past the hourly
 * limit, or when the throttle itself fails, this throws: the client's existing failure path rolls the tick
 * back and shows the save-failed toast, so nothing looks saved that was not.
 */
async function countAdd(userId: string): Promise<void> {
  let allowed: boolean;
  try {
    allowed = await allowEpisodeWrite(userId);
  } catch (err) {
    logFailure("episode write throttle", err);
    throw new Error("episode write failed");
  }
  if (!allowed) throw new Error("episode write refused");
}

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
    await countAdd(userId);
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

  await countAdd(userId);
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
