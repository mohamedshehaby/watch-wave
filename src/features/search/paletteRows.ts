import { paths } from "@/app/paths";
import { posterUrl, profileUrl } from "@/lib/tmdb/images";
import type { SearchHit } from "@/lib/types";

/** Hits shown in the palette, before the trailing "Search all results" row.
 * The full result set lives on /search; the palette is a jump list. */
export const PALETTE_RESULT_LIMIT = 8;

export const SEARCH_ALL_ROW_KEY = "search-all";

export interface PaletteRow {
  key: string;
  href: string;
  /** A hit's title or name. The last row carries the trimmed query: the palette words that row itself. */
  title: string;
  /** Release year for media, known-for department for people (TMDB's English word), "" for the last row. */
  subtitle: string;
  /** The hit's kind, a key of `search.client.palette.kind`, or "" for the last row. */
  kindLabel: SearchHit["kind"] | "";
  imageUrl: string | null;
}

function hitRow(hit: SearchHit): PaletteRow {
  if (hit.kind === "person") {
    return {
      key: `person-${hit.id}`,
      href: paths.person(hit.id),
      title: hit.name,
      subtitle: hit.knownForDepartment ?? "",
      kindLabel: "person",
      imageUrl: profileUrl(hit.profilePath, "w185"),
    };
  }
  return {
    key: `${hit.kind}-${hit.id}`,
    href: hit.kind === "movie" ? paths.movieDetails(hit.id) : paths.seriesDetails(hit.id),
    title: hit.title,
    subtitle: hit.releaseDate.slice(0, 4),
    kindLabel: hit.kind,
    imageUrl: posterUrl(hit.posterPath, "w342"),
  };
}

/**
 * Every row the palette renders, in order, as one flat list — the trailing
 * "Search all results" row is a row like any other so arrow keys, Enter and
 * the active-row highlight need no special case for it.
 */
export function buildPaletteRows(hits: SearchHit[], query: string): PaletteRow[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  return [
    ...hits.slice(0, PALETTE_RESULT_LIMIT).map(hitRow),
    {
      key: SEARCH_ALL_ROW_KEY,
      href: paths.search(trimmed),
      title: trimmed,
      subtitle: "",
      kindLabel: "",
      imageUrl: null,
    },
  ];
}

/** Next active row index, wrapping at both ends; 0 for an empty list. */
export function moveActiveIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (((current + delta) % length) + length) % length;
}
