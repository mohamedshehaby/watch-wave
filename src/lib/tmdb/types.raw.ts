export interface RawGenre {
  id: number;
  name: string;
}
export interface RawGenreList {
  genres: RawGenre[];
}

export interface RawPaginated<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export interface RawMovieSummary {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  vote_average: number;
  genre_ids: number[];
}

export interface RawTvSummary {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date?: string;
  vote_average: number;
  genre_ids: number[];
}

export interface RawProductionCompany {
  id: number;
  name: string;
  origin_country: string;
  logo_path: string | null;
}

export interface RawMovieDetails extends Omit<RawMovieSummary, "genre_ids"> {
  genres: RawGenre[];
  original_title: string;
  homepage: string | null;
  production_companies: RawProductionCompany[];
  runtime: number | null;
  tagline: string | null;
}

export interface RawSeason {
  id: number;
  name: string;
  overview: string;
  season_number: number;
  episode_count: number;
  air_date: string | null;
  poster_path: string | null;
}

export interface RawTvDetails extends Omit<RawTvSummary, "genre_ids"> {
  genres: RawGenre[];
  original_name: string;
  homepage: string | null;
  production_companies: RawProductionCompany[];
  seasons: RawSeason[];
  number_of_episodes: number;
  number_of_seasons: number;
  tagline: string | null;
}

export interface RawVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
  published_at: string;
}
export interface RawVideoList {
  id: number;
  results: RawVideo[];
}
