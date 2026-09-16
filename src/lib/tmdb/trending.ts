import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap } from "./genres";
import { toPage as toMoviePage } from "./movies";
import { KNOWN_FOR_LIMIT } from "./search";
import { toPage as toTvPage } from "./series";
import type {
  RawMovieSummary,
  RawPaginated,
  RawTrendingPerson,
  RawTvSummary,
} from "./types.raw";
import type {
  MediaSummary,
  Paginated,
  PersonSummary,
  TrendingMediaType,
  TrendingWindow,
} from "@/lib/types";

/** The known-for title list is rebuilt here rather than imported from
 * `search.ts`: only the LIMIT is shared vocabulary, and /trending/person's
 * entries are a narrower shape than /search/multi's union. */
function knownForTitles(raw: RawTrendingPerson["known_for"]): string[] {
  return (raw ?? [])
    .map((k) => (k.media_type === "movie" ? k.title : k.name))
    .filter((t): t is string => Boolean(t))
    .slice(0, KNOWN_FOR_LIMIT);
}

export function mapTrendingPerson(raw: RawTrendingPerson): PersonSummary {
  return {
    id: raw.id,
    name: raw.name,
    profilePath: raw.profile_path ?? null,
    knownForDepartment: raw.known_for_department ?? null,
    knownFor: knownForTitles(raw.known_for),
  };
}

/** /trending/{movie,tv}/{day,week}. Returns the shared MediaSummary shape so a
 * single grid can render either kind. */
export async function getTrendingMedia(
  type: TrendingMediaType,
  window: TrendingWindow,
  page = 1,
): Promise<Paginated<MediaSummary>> {
  if (type === "movie") {
    const [genres, raw] = await Promise.all([
      getMovieGenreMap(),
      tmdbFetch<RawPaginated<RawMovieSummary>>(`/trending/movie/${window}`, { page }),
    ]);
    return toMoviePage(raw, genres);
  }

  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>(`/trending/tv/${window}`, { page }),
  ]);
  return toTvPage(raw, genres);
}

/** /trending/person/{day,week}. No genre map is needed: a person carries no
 * genre_ids. */
export async function getTrendingPeople(
  window: TrendingWindow,
  page = 1,
): Promise<Paginated<PersonSummary>> {
  const raw = await tmdbFetch<RawPaginated<RawTrendingPerson>>(
    `/trending/person/${window}`,
    { page },
  );
  return {
    items: raw.results.map(mapTrendingPerson),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}
