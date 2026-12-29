import { z } from "zod";
import { MAX_GENRES, PREFERENCE_LANGUAGES, START_PAGES } from "@/lib/preferences";

// What setPreferences accepts. Server only: importing this from a client component would ship zod to the browser.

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
  // Optional: the form sends it only when the user changed that switch (see PreferencesInput).
  emailNewEpisodes: z.boolean().optional(),
});
