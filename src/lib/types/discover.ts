/**
 * Client-safe discover filter vocabulary. Both the server parser
 * (`@/lib/discoverQuery`), the URL builders (`@/app/paths`) and the client
 * filter row (`features/media/DiscoverFilters`) read these, so they must not
 * pull in anything from `src/lib/tmdb/*`.
 */
export type DiscoverSort = "popularity" | "rating" | "newest";
export type TvStatusFilter = "returning" | "ended";

export interface DiscoverQuery {
  page?: number;
  sort?: DiscoverSort;
  /** Release / first-air year. */
  year?: number;
  /** Integer 1..9; implies a minimum vote count in the TMDB mapper. */
  minRating?: number;
  /** ISO 639-1 code from DISCOVER_LANGUAGES. */
  language?: string;
  /** Series only. */
  status?: TvStatusFilter;
  /** Viewer-relative: narrow to the signed-in viewer's saved services; ignored signed out or without services. */
  services?: "mine";
}

export const DISCOVER_SORTS: readonly DiscoverSort[] = ["popularity", "rating", "newest"];

export const DISCOVER_SORT_LABELS: Record<DiscoverSort, string> = {
  popularity: "Most popular",
  rating: "Highest rated",
  newest: "Newest first",
};

export const TV_STATUS_FILTERS: readonly TvStatusFilter[] = ["returning", "ended"];

export const TV_STATUS_LABELS: Record<TvStatusFilter, string> = {
  returning: "Returning",
  ended: "Ended",
};

/** The languages offered in the filter row, in TMDB catalogue-size order. */
export const DISCOVER_LANGUAGES: readonly { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "hi", label: "Hindi" },
  { code: "ar", label: "Arabic" },
  { code: "pt", label: "Portuguese" },
  { code: "zh", label: "Chinese" },
];

/** The "5+ / 6+ / 7+ / 8+" options the Select offers. */
export const DISCOVER_MIN_RATINGS: readonly number[] = [5, 6, 7, 8];

/** Oldest year the Select offers (spec §3.5). */
export const DISCOVER_YEAR_FLOOR = 1950;
/** Oldest year the parser accepts from a hand-typed URL (spec §3.2). */
export const DISCOVER_YEAR_MIN = 1900;

export const DEFAULT_DISCOVER_QUERY: Required<Pick<DiscoverQuery, "page" | "sort">> = {
  page: 1,
  sort: "popularity",
};
