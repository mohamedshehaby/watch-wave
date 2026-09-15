/** One TMDB keyword, from /{movie,tv}/{id}/keywords and /keyword/{id}. */
export interface Keyword {
  id: number;
  name: string;
}

/**
 * Ready-to-render absolute URLs, or null when TMDB has no id for that service.
 * The mapper (lib/tmdb/externalIds.ts) turns TMDB's bare handles/ids into these,
 * so no UI component ever has to know a service's URL shape.
 */
export interface ExternalLinks {
  imdb: string | null;
  facebook: string | null;
  instagram: string | null;
  twitter: string | null;
  homepage: string | null;
}

/** One image from a TMDB /images response. `path` is TMDB-relative; build a src with lib/tmdb/images.ts. */
export interface ImageInfo {
  path: string;
  width: number;
  height: number;
  aspectRatio: number;
}

/** Backdrops and posters for one title, each already capped and sorted by the mapper. */
export interface MediaImages {
  backdrops: ImageInfo[];
  posters: ImageInfo[];
}

/**
 * A US age rating. `rating` is null when TMDB has no US entry at all.
 * `releaseDate` is the "YYYY-MM-DD" date of the US release the rating came from
 * (movies only; TV content ratings carry no date), stored date-only so the
 * existing formatDate can consume it unchanged.
 */
export interface Certification {
  rating: string | null;
  releaseDate: string | null;
}
