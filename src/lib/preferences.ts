import { paths } from "@/app/paths";

// Pure rules for the UserPreferences row, shared by the actions, the form and the sign-in landing.
// The input schema is in preferencesSchema.ts, so the browser gets these rules without zod.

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
  /** Opted in to the daily new-episode email (src/lib/newEpisodeEmails.ts); off unless the user turns it on. */
  emailNewEpisodes: boolean;
};

/**
 * What the form sends to setPreferences: every field but the email switch, which goes only when the user
 * changed it there. That column is also written from outside the form (the unsubscribe link turns it off),
 * so a form opened before that must not write its old value back: absent, the stored value is kept.
 */
export type PreferencesInput = Omit<Preferences, "emailNewEpisodes"> & { emailNewEpisodes?: boolean };

/** What a user with no row has. */
export const DEFAULT_PREFERENCES: Preferences = {
  language: null,
  startPage: "home",
  movieGenreIds: [],
  tvGenreIds: [],
  hideSpoilers: false,
  emailNewEpisodes: false,
};

/** A stored row (plain strings in the database) as Preferences; anything unknown falls back to the default. */
export function toPreferences(row: {
  language: string | null;
  startPage: string;
  movieGenreIds: number[];
  tvGenreIds: number[];
  hideSpoilers: boolean;
  emailNewEpisodes: boolean;
} | null): Preferences {
  if (!row) return DEFAULT_PREFERENCES;
  return {
    language: PREFERENCE_LANGUAGES.find((l) => l === row.language) ?? null,
    startPage: toStartPage(row.startPage),
    movieGenreIds: row.movieGenreIds,
    tvGenreIds: row.tvGenreIds,
    hideSpoilers: row.hideSpoilers,
    emailNewEpisodes: row.emailNewEpisodes,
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

/**
 * Whether this account's address may be emailed, which the new-episode switch needs to turn on. An account
 * with a password must have confirmed its address; one without signs in through a provider, which vouches
 * for it. The account page shows VerifyEmailBanner exactly when this is false, and `CONFIRMED_EMAIL` in
 * src/lib/newEpisodeEmails.ts is the same rule as a database filter: keep the two equal.
 */
export const emailConfirmed = (user: { emailVerified: Date | null; hasPassword: boolean }): boolean =>
  user.emailVerified !== null || !user.hasPassword;
