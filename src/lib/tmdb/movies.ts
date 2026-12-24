import { tmdbFetch, tmdbFetchFilled } from "./client";
import { genreNames, getMovieGenreMap, type GenreMap } from "./genres";
import type {
  RawMovieDetails, RawMovieSummary, RawPaginated, RawVideoList,
} from "./types.raw";
import { mapVideo, videoParams } from "./videos";
import type { MovieDetails, MovieSummary, Paginated, Video } from "@/lib/types";

export const MOVIE_LISTS = {
  trending: "/trending/movie/day",
  popular: "/movie/popular",
  top_rated: "/movie/top_rated",
  upcoming: "/movie/upcoming",
  now_playing: "/movie/now_playing",
} as const;

export type MovieListKind = keyof typeof MOVIE_LISTS;

export function isMovieListKind(value: string): value is MovieListKind {
  return Object.prototype.hasOwnProperty.call(MOVIE_LISTS, value);
}

export function mapMovieSummary(raw: RawMovieSummary, genres: GenreMap): MovieSummary {
  return {
    mediaType: "movie",
    id: raw.id,
    title: raw.title,
    overview: raw.overview ?? "",
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.release_date ?? "",
    rating: raw.vote_average,
    genres: genreNames(raw.genre_ids, genres),
  };
}

export function mapMovieDetails(raw: RawMovieDetails): MovieDetails {
  return {
    mediaType: "movie",
    id: raw.id,
    title: raw.title,
    overview: raw.overview ?? "",
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.release_date ?? "",
    rating: raw.vote_average,
    voteCount: raw.vote_count ?? 0,
    genres: raw.genres.map((g) => g.name),
    originalTitle: raw.original_title,
    homepage: raw.homepage,
    productionCompanies: raw.production_companies.map((c) => ({
      id: c.id, name: c.name, originCountry: c.origin_country, logoPath: c.logo_path,
    })),
    runtime: raw.runtime,
    tagline: raw.tagline,
    collection: raw.belongs_to_collection
      ? { id: raw.belongs_to_collection.id, name: raw.belongs_to_collection.name }
      : null,
  };
}

export function toPage(raw: RawPaginated<RawMovieSummary>, genres: GenreMap): Paginated<MovieSummary> {
  return {
    items: raw.results.map((r) => mapMovieSummary(r, genres)),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

export async function getMovies(kind: MovieListKind, page = 1): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>(MOVIE_LISTS[kind], { page }),
  ]);
  return toPage(raw, genres);
}

export async function getMovieDetails(id: string | number): Promise<MovieDetails> {
  return mapMovieDetails(await tmdbFetchFilled<RawMovieDetails>(`/movie/${id}`, ["overview", "tagline"]));
}

export async function getMovieVideos(id: string | number): Promise<Video[]> {
  const raw = await tmdbFetch<RawVideoList>(`/movie/${id}/videos`, await videoParams());
  return raw.results.map(mapVideo);
}

export async function getSimilarMovies(id: string | number, page = 1): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>(`/movie/${id}/similar`, { page }),
  ]);
  return toPage(raw, genres);
}
