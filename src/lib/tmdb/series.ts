import { tmdbFetch, tmdbFetchFilled } from "./client";
import { genreNames, getTvGenreMap, type GenreMap } from "./genres";
import { mapVideo, videoParams } from "./videos";
import type { RawPaginated, RawTvDetailsWithCredits, RawTvSummary, RawVideoList } from "./types.raw";
import { CREATOR_JOB } from "@/lib/types";
import type { Paginated, TvShowDetails, TvShowSummary, Video } from "@/lib/types";

export const TV_LISTS = {
  trending: "/trending/tv/day",
  popular: "/tv/popular",
  top_rated: "/tv/top_rated",
  on_the_air: "/tv/on_the_air",
  airing_today: "/tv/airing_today",
} as const;

export type TvListKind = keyof typeof TV_LISTS;

export function isTvListKind(value: string): value is TvListKind {
  return Object.prototype.hasOwnProperty.call(TV_LISTS, value);
}

export function mapTvShowSummary(raw: RawTvSummary, genres: GenreMap): TvShowSummary {
  return {
    mediaType: "tv",
    id: raw.id,
    title: raw.name,
    overview: raw.overview ?? "",
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.first_air_date ?? "",
    rating: raw.vote_average,
    genres: genreNames(raw.genre_ids, genres),
  };
}

// Season 0 and episodes below 1 are never trackable (as in episode tracking), so such an airing is null.
function mapAiring(e: RawTvDetailsWithCredits["next_episode_to_air"]): TvShowDetails["nextEpisode"] {
  if (!e || e.season_number < 1 || e.episode_number < 1) return null;
  return {
    seasonNumber: e.season_number, episodeNumber: e.episode_number, name: e.name,
    airDate: e.air_date || null, stillPath: e.still_path,
  };
}

export function mapTvShowDetails(raw: RawTvDetailsWithCredits): TvShowDetails {
  return {
    mediaType: "tv",
    id: raw.id,
    title: raw.name,
    overview: raw.overview ?? "",
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.first_air_date ?? "",
    rating: raw.vote_average,
    voteCount: raw.vote_count ?? 0,
    genres: raw.genres.map((g) => g.name),
    originalTitle: raw.original_name,
    homepage: raw.homepage,
    productionCompanies: raw.production_companies.map((c) => ({
      id: c.id, name: c.name, originCountry: c.origin_country, logoPath: c.logo_path,
    })),
    seasons: raw.seasons.map((s) => ({
      id: s.id, name: s.name, overview: s.overview, seasonNumber: s.season_number,
      episodeCount: s.episode_count, airDate: s.air_date, posterPath: s.poster_path,
    })),
    numberOfEpisodes: raw.number_of_episodes,
    numberOfSeasons: raw.number_of_seasons,
    episodeRunTime: raw.episode_run_time?.find((minutes) => minutes > 0) ?? null,
    lastEpisodeRuntime: (mapAiring(raw.last_episode_to_air) && raw.last_episode_to_air?.runtime) || null,
    tagline: raw.tagline,
    status: raw.status,
    lastEpisode: mapAiring(raw.last_episode_to_air),
    nextEpisode: mapAiring(raw.next_episode_to_air),
    // TMDB sends created_by without a `job`; CREATOR_JOB supplies one so a
    // series' creators and a movie's crew share the CrewMember type and the
    // same KeyCrew grouping.
    creators: raw.created_by.map((c) => ({
      id: c.id, name: c.name, job: CREATOR_JOB, profilePath: c.profile_path,
    })),
    networks: raw.networks.map((n) => ({ id: n.id, name: n.name, logoPath: n.logo_path })),
  };
}

export function toPage(raw: RawPaginated<RawTvSummary>, genres: GenreMap): Paginated<TvShowSummary> {
  return {
    items: raw.results.map((r) => mapTvShowSummary(r, genres)),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

export async function getTvShows(kind: TvListKind, page = 1): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>(TV_LISTS[kind], { page }),
  ]);
  return toPage(raw, genres);
}

export async function getTvShowDetails(id: string | number): Promise<TvShowDetails> {
  return mapTvShowDetails(await tmdbFetchFilled<RawTvDetailsWithCredits>(`/tv/${id}`, ["overview", "tagline"]));
}

export async function getTvShowVideos(id: string | number): Promise<Video[]> {
  const raw = await tmdbFetch<RawVideoList>(`/tv/${id}/videos`, await videoParams());
  return raw.results.map(mapVideo);
}

export async function getSimilarTvShows(id: string | number, page = 1): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>(`/tv/${id}/similar`, { page }),
  ]);
  return toPage(raw, genres);
}
