"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import { followedShowIds, watchedEpisodeKeys } from "@/lib/queries/followedShows";
import { MAX_SHOWS } from "@/lib/upcoming";

const showIdsSchema = z.array(z.number().int().min(1)).max(MAX_SHOWS);

/**
 * Series the signed-in user follows (see followedShowIds), at most `limit`, never more than MAX_SHOWS + 1,
 * the one extra that tells the page it was capped.
 */
export async function getFollowedShowIds(limit: number): Promise<number[]> {
  if (!Number.isInteger(limit) || limit < 1) return [];
  const userId = await currentUserId();
  if (!userId) return [];
  return followedShowIds(userId, Math.min(limit, MAX_SHOWS + 1));
}

/** `showId:season:episode` for every episode of these shows the user has watched. */
export async function getWatchedEpisodeKeys(showIds: number[]): Promise<string[]> {
  const ids = showIdsSchema.parse(showIds);
  if (ids.length === 0) return [];
  const userId = await currentUserId();
  if (!userId) return [];
  return watchedEpisodeKeys(userId, ids);
}
