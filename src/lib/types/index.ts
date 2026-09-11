export * from "./common";
export * from "./movie";
export * from "./series";

// Transitional aliases, removed in Task 8.
import type { MediaSummary, Paginated, ProductionCompany } from "./common";
import type { Season } from "./series";

export type Media = MediaSummary;
export type MediaList = { medias: MediaSummary[]; totalPages: number };
// Deliberately omits `mediaType`: src/lib/queries/apiMovies.ts and
// apiSeries.ts (Task 4/5 will replace them) build this shape without it, and
// Billboard.tsx accepts `Media | MediaDetails`, so requiring `mediaType` here
// would break that existing, unedited call site.
export type MediaDetails = Omit<MediaSummary, "mediaType"> & {
  originalTitle: string;
  homepage: string | null;
};
export type { Paginated as MediaPage };

// The old, pre-mediaType/runtime/tagline shape still produced by
// src/lib/queries/apiMovies.ts and apiSeries.ts (Task 4/5 will replace those
// call sites). These local exports intentionally shadow the new MovieDetails
// and TvShowDetails re-exported above from ./movie and ./series for anything
// importing from this barrel; the new shapes stay reachable by importing
// directly from "@/lib/types/movie" and "@/lib/types/series".
type LegacyDetailsFields = {
  id: number;
  title: string;
  releaseDate: string;
  rating: number;
  posterPath: string;
  backdropPath: string;
  overview: string;
  genres: string[];
  originalTitle: string;
  homepage: string;
  productionCompanies: ProductionCompany[];
};

export type MovieDetails = LegacyDetailsFields;
export type TvShowDetails = LegacyDetailsFields & {
  seasons: Season[];
  numberEpisodes: number;
  numberOfSeasons: number;
};
