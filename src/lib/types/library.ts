import type { MediaType } from "./common";

export type LibraryMedia = {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
};

export type WatchStateValue = "watchlist" | "watched";

export type WatchlistTab = WatchStateValue | "rated";

export type Unauthenticated = { error: "unauthenticated" };

/** A TMDB title an imported row can match: a /find or /search/movie result, mapped. */
export type ImportCandidate = {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  year: number | null;
  voteCount: number;
};
