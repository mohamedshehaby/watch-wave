export type MediaType = "movie" | "tv";

export interface Genre {
  id: number;
  name: string;
}

export interface Video {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
  publishedAt: string;
}

export interface ProductionCompany {
  id: number;
  name: string;
  originCountry: string;
  logoPath: string | null;
}

/** Fields every card, row and billboard needs, shared by movies and series. */
export interface MediaSummary {
  mediaType: MediaType;
  id: number;
  title: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string;
  rating: number;
  genres: string[];
}

export interface Paginated<T> {
  items: T[];
  page: number;
  totalPages: number;
  totalResults: number;
}

export interface CastMember {
  id: number;
  name: string;
  character: string | null;
  profilePath: string | null;
  order: number;
}
