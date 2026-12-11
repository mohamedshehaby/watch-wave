import { tmdbLanguage } from "@/i18n/format";
import type { Locale } from "@/i18n/routing";
import { tmdbFetch } from "./client";
import { genreNames, getMovieGenreMap, getTvGenreMap, type GenreMap } from "./genres";
import type { RawKnownFor, RawMovieResult, RawPaginated, RawSearchMultiResult } from "./types.raw";
import { KIND_ORDER, type HitCounts, type ImportCandidate, type Paginated, type SearchHit } from "@/lib/types";

// Re-exported so existing consumers of this module keep working: these are
// pure client-safe values (no TMDB client code), so they live in
// `@/lib/types/search` rather than being defined in this server-only module
// — see `src/features/search/SearchTabs.tsx`, which is a "use client"
// component and must not pull `tmdbFetch`/`TMDB_API_KEY` into the browser
// bundle by importing from this file.
export { KIND_ORDER, type HitCounts };

export const KNOWN_FOR_LIMIT = 3;

export function mapKnownFor(raw: RawKnownFor[] | undefined): string[] {
  return (raw ?? [])
    .map((k) => (k.media_type === "movie" ? k.title : k.name))
    .filter((t): t is string => Boolean(t))
    .slice(0, KNOWN_FOR_LIMIT);
}

/** Maps one /search/multi result to a SearchHit, or null for a media_type
 * this app doesn't render (TMDB's multi search can only return movie, tv or
 * person today, but the raw shape leaves the field as a bare string so a
 * future TMDB addition degrades to "dropped" instead of a runtime crash). */
export function mapSearchHit(
  raw: RawSearchMultiResult,
  movieGenres: GenreMap,
  tvGenres: GenreMap,
): SearchHit | null {
  if (raw.media_type === "movie") {
    return {
      kind: "movie",
      mediaType: "movie",
      id: raw.id,
      title: raw.title ?? "",
      overview: raw.overview ?? "",
      posterPath: raw.poster_path ?? null,
      backdropPath: raw.backdrop_path ?? null,
      releaseDate: raw.release_date ?? "",
      rating: raw.vote_average ?? 0,
      genres: genreNames(raw.genre_ids ?? [], movieGenres),
    };
  }

  if (raw.media_type === "tv") {
    return {
      kind: "tv",
      mediaType: "tv",
      id: raw.id,
      title: raw.name ?? "",
      overview: raw.overview ?? "",
      posterPath: raw.poster_path ?? null,
      backdropPath: raw.backdrop_path ?? null,
      releaseDate: raw.first_air_date ?? "",
      rating: raw.vote_average ?? 0,
      genres: genreNames(raw.genre_ids ?? [], tvGenres),
    };
  }

  if (raw.media_type === "person") {
    return {
      kind: "person",
      id: raw.id,
      name: raw.name ?? "",
      profilePath: raw.profile_path ?? null,
      knownForDepartment: raw.known_for_department ?? null,
      knownFor: mapKnownFor(raw.known_for),
    };
  }

  return null;
}

/** Counts hits by kind, e.g. to label search tabs "Movies (4 on this page)". */
export function countByKind(hits: SearchHit[]): HitCounts {
  const counts: HitCounts = { movie: 0, tv: 0, person: 0 };
  for (const hit of hits) counts[hit.kind] += 1;
  return counts;
}

/** The kind a tab strip should default to when `?tab=` is absent or unknown:
 * the first kind in KIND_ORDER that has at least one hit on this page. */
export function firstNonEmptyKind(counts: HitCounts): SearchHit["kind"] {
  return KIND_ORDER.find((kind) => counts[kind] > 0) ?? "movie";
}

export async function searchMulti(query: string, page = 1, locale?: Locale): Promise<Paginated<SearchHit>> {
  // Only /api/search passes a locale: a route handler has no page to take the language from.
  const language = locale && tmdbLanguage(locale);
  const [movieGenres, tvGenres, raw] = await Promise.all([
    getMovieGenreMap(language),
    getTvGenreMap(language),
    tmdbFetch<RawPaginated<RawSearchMultiResult>>("/search/multi", {
      query,
      page,
      include_adult: "false",
      language,
    }),
  ]);

  const items = raw.results
    .map((r) => mapSearchHit(r, movieGenres, tvGenres))
    .filter((h): h is SearchHit => h !== null);

  return {
    items,
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

/** "1995-12-15" -> 1995; null when TMDB has no date. */
export function yearOf(date: string | undefined): number | null {
  const year = Number(date?.slice(0, 4));
  return year > 0 ? year : null;
}

export function mapMovieCandidate(raw: RawMovieResult): ImportCandidate {
  return {
    mediaType: "movie",
    tmdbId: raw.id,
    title: raw.title ?? "",
    originalTitle: raw.original_title ?? "",
    posterPath: raw.poster_path ?? null,
    year: yearOf(raw.release_date),
    voteCount: raw.vote_count ?? 0,
  };
}

/**
 * The first page of /search/movie for a Letterboxd row. `year` is TMDB's "released that year in any form"
 * filter, not `primary_release_year`: Letterboxd dates a film by its first release (a festival premiere), and
 * a primary-year search for Crash (2004) finds only an obscure namesake, not Paul Haggis's film (US 2005).
 */
export async function searchMovies(query: string, year?: number): Promise<ImportCandidate[]> {
  const raw = await tmdbFetch<RawPaginated<RawMovieResult>>("/search/movie", { query, year, include_adult: "false" });
  return raw.results.map(mapMovieCandidate);
}
