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
