import { tmdbFetch } from "./client";
import { getMovieGenreMap, type GenreMap } from "./genres";
import { mapMovieSummary } from "./movies";
import type { RawCollection } from "./types.raw";
import type { Collection } from "@/lib/types";

export function mapCollection(raw: RawCollection, genres: GenreMap): Collection {
  const parts = raw.parts
    .map((p) => mapMovieSummary(p, genres))
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));

  return {
    id: raw.id,
    name: raw.name,
    overview: raw.overview,
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    parts,
  };
}

export async function getCollection(id: string | number): Promise<Collection> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawCollection>(`/collection/${id}`),
  ]);
  return mapCollection(raw, genres);
}
