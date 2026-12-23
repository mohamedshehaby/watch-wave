import { tmdbFetch } from "./client";
import { mapMovieCandidate, yearOf } from "./search";
import type { RawExternalIds, RawFindResponse, RawMovieResult, RawTvResult } from "./types.raw";
import { IMDB_ID, type FindResult } from "@/lib/libraryImport";
import type { ExternalLinks, ImportCandidate, MediaType } from "@/lib/types";

const IMDB_BASE = "https://www.imdb.com";
const FACEBOOK_BASE = "https://www.facebook.com";
const INSTAGRAM_BASE = "https://www.instagram.com";
/** Twitter handles resolve on x.com; TMDB still calls the field twitter_id. */
const X_BASE = "https://x.com";

/** TMDB sends "" (not null) for some person services, so blank-after-trim counts as absent. */
function handle(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function serviceUrl(base: string, value: string | null | undefined): string | null {
  const id = handle(value);
  return id ? `${base}/${id}` : null;
}

/** TMDB's homepage is free text anyone can edit: only an absolute http(s) URL becomes a link. */
function webUrl(value: string | null | undefined): string | null {
  const url = handle(value);
  return url && URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) ? url : null;
}

/** "nm…" is a person, "tt…" a title — decided from the id itself so no caller passes a kind. */
function imdbUrl(value: string | null | undefined): string | null {
  const id = handle(value);
  if (!id) return null;
  return `${IMDB_BASE}/${id.startsWith("nm") ? "name" : "title"}/${id}`;
}

export function mapExternalLinks(
  raw: RawExternalIds,
  homepage: string | null = null,
): ExternalLinks {
  return {
    imdb: imdbUrl(raw.imdb_id),
    facebook: serviceUrl(FACEBOOK_BASE, raw.facebook_id),
    instagram: serviceUrl(INSTAGRAM_BASE, raw.instagram_id),
    twitter: serviceUrl(X_BASE, raw.twitter_id),
    homepage: webUrl(homepage),
  };
}

/** `homepage` comes from the already-fetched MovieDetails — TMDB does not repeat it here. */
export async function getMovieExternalIds(
  id: string | number,
  homepage: string | null = null,
): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/movie/${id}/external_ids`), homepage);
}

export async function getTvExternalIds(
  id: string | number,
  homepage: string | null = null,
): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/tv/${id}/external_ids`), homepage);
}

/** People have no homepage field in this app's Person type, so none is threaded through. */
export async function getPersonExternalIds(id: string | number): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/person/${id}/external_ids`));
}

function mapTvCandidate(raw: RawTvResult): ImportCandidate {
  return {
    mediaType: "tv",
    tmdbId: raw.id,
    title: raw.name ?? "",
    originalTitle: raw.original_name ?? "",
    posterPath: raw.poster_path ?? null,
    year: yearOf(raw.first_air_date),
    voteCount: raw.vote_count ?? 0,
  };
}

/** What TMDB knows under an IMDb title id. The id is checked before it goes into the path. */
export async function findByImdbId(imdbId: string): Promise<FindResult> {
  if (!IMDB_ID.test(imdbId)) throw new Error("Not an IMDb title id");
  const raw = await tmdbFetch<RawFindResponse>(`/find/${imdbId}`, { external_source: "imdb_id" });
  return {
    movies: (raw.movie_results ?? []).map(mapMovieCandidate),
    tv: (raw.tv_results ?? []).map(mapTvCandidate),
    episode: (raw.tv_episode_results ?? []).length > 0,
  };
}

/**
 * The title TMDB has under its own id, for an import row that names one (Trakt): the id is checked, never
 * trusted, and the stored name and poster come from this answer. A missing title throws TmdbError 404.
 */
export async function findByTmdbId(mediaType: MediaType, tmdbId: number): Promise<ImportCandidate> {
  if (!Number.isInteger(tmdbId) || tmdbId < 1) throw new Error("Not a TMDB id");
  return mediaType === "movie"
    ? mapMovieCandidate(await tmdbFetch<RawMovieResult>(`/movie/${tmdbId}`))
    : mapTvCandidate(await tmdbFetch<RawTvResult>(`/tv/${tmdbId}`));
}
