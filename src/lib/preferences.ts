import { z } from "zod";
import { paths } from "@/app/paths";

// Pure rules for the UserPreferences row, shared by the actions, the form and the sign-in landing.

export const MAX_GENRES = 10;
export const START_PAGES = ["home", "watchlist", "upcoming"] as const;
export type StartPage = (typeof START_PAGES)[number];
export const PREFERENCE_LANGUAGES = ["en", "ar"] as const;
export type PreferenceLanguage = (typeof PREFERENCE_LANGUAGES)[number];

export type Preferences = {
  /** Where sign-in lands; null = the language of the page the visitor signed in on. */
  language: PreferenceLanguage | null;
  startPage: StartPage;
  movieGenreIds: number[];
  tvGenreIds: number[];
  hideSpoilers: boolean;
};

/** What a user with no row has. */
export const DEFAULT_PREFERENCES: Preferences = {
  language: null,
  startPage: "home",
  movieGenreIds: [],
  tvGenreIds: [],
  hideSpoilers: false,
};

// TMDB genre ids, stored as Postgres INTEGER; a set, so deduped and sorted (also a canonical /discover cache key).
// The cap counts distinct ids.
const genreIds = z
  .array(z.number().int().positive().max(2 ** 31 - 1))
  .transform((ids) => Array.from(new Set(ids)).sort((a, b) => a - b))
  .refine((ids) => ids.length <= MAX_GENRES);

export const preferencesSchema = z.object({
  language: z.enum(PREFERENCE_LANGUAGES).nullable(),
  startPage: z.enum(START_PAGES),
  movieGenreIds: genreIds,
  tvGenreIds: genreIds,
  hideSpoilers: z.boolean(),
});

/** A stored row (plain strings in the database) as Preferences; anything unknown falls back to the default. */
export function toPreferences(row: {
  language: string | null;
  startPage: string;
  movieGenreIds: number[];
  tvGenreIds: number[];
  hideSpoilers: boolean;
} | null): Preferences {
  if (!row) return DEFAULT_PREFERENCES;
  return {
    language: PREFERENCE_LANGUAGES.find((l) => l === row.language) ?? null,
    startPage: toStartPage(row.startPage),
    movieGenreIds: row.movieGenreIds,
    tvGenreIds: row.tvGenreIds,
    hideSpoilers: row.hideSpoilers,
  };
}

export const toStartPage = (value: unknown): StartPage => START_PAGES.find((p) => p === value) ?? "home";

/** The locale-free path sign-in opens. */
export function startPath(startPage: StartPage): string {
  if (startPage === "watchlist") return paths.watchlist();
  if (startPage === "upcoming") return paths.upcoming();
  return paths.home();
}

export const preferencesQueryKey = (userId: string) => ["preferences", userId] as const;
