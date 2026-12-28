"use server";

import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import {
  DEFAULT_PREFERENCES,
  toPreferences,
  type Preferences,
} from "@/lib/preferences";
import { preferencesSchema } from "@/lib/preferencesSchema";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import type { Unauthenticated } from "@/lib/types/library";

// The signed-in user's UserPreferences row; every query is scoped by the session's user id.

const select = {
  language: true, startPage: true, movieGenreIds: true, tvGenreIds: true, hideSpoilers: true, emailNewEpisodes: true,
} as const;

/** The user's preferences; the defaults signed out or with no row. */
export async function getPreferences(): Promise<Preferences> {
  const userId = await currentUserId();
  if (!userId) return DEFAULT_PREFERENCES;
  return toPreferences(await db.userPreferences.findUnique({ where: { userId }, select }));
}

/** Where LoginForm goes right after sign-in. */
export async function getSignInLanding(): Promise<Pick<Preferences, "language" | "startPage">> {
  const { language, startPage } = await getPreferences();
  return { language, startPage };
}

/** Ids TMDB's catalogue lists; when TMDB cannot be asked they are kept as sent (an unknown id just never matches). */
async function known(ids: number[], catalogue: () => Promise<{ id: number }[]>): Promise<number[]> {
  if (ids.length === 0) return ids;
  try {
    const listed = new Set((await catalogue()).map((g) => g.id));
    return ids.filter((id) => listed.has(id));
  } catch (e) {
    console.warn("genre catalogue unavailable, preferences saved unchecked", e);
    return ids;
  }
}

export async function setPreferences(
  input: Preferences,
): Promise<Preferences | { error: "invalid" } | Unauthenticated> {
  const parsed = preferencesSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  // After the session check, so a signed-out caller never reaches TMDB.
  const [movieGenreIds, tvGenreIds] = await Promise.all([
    known(parsed.data.movieGenreIds, getMovieGenres),
    known(parsed.data.tvGenreIds, getTvGenres),
  ]);
  const data = { ...parsed.data, movieGenreIds, tvGenreIds };
  await db.userPreferences.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return data;
}
