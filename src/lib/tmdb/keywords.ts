import { tmdbFetch } from "./client";
import type { RawKeyword, RawMovieKeywords, RawTvKeywords } from "./types.raw";
import type { Keyword } from "@/lib/types";

export function mapKeyword(raw: RawKeyword): Keyword {
  return { id: raw.id, name: raw.name };
}

/** Movies nest their keywords under `keywords`. Optional section: callers catch. */
export async function getMovieKeywords(id: string | number): Promise<Keyword[]> {
  const raw = await tmdbFetch<RawMovieKeywords>(`/movie/${id}/keywords`);
  return raw.keywords.map(mapKeyword);
}

/** Series nest the identical list under `results` — the only difference between the two endpoints. */
export async function getTvKeywords(id: string | number): Promise<Keyword[]> {
  const raw = await tmdbFetch<RawTvKeywords>(`/tv/${id}/keywords`);
  return raw.results.map(mapKeyword);
}

/** Required data for /keywords/[id]: a 404 here must reach the view as a TmdbError. */
export async function getKeyword(id: string | number): Promise<Keyword> {
  return mapKeyword(await tmdbFetch<RawKeyword>(`/keyword/${id}`));
}
