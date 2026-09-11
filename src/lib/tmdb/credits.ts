import { tmdbFetch } from "./client";
import type { RawCastMember, RawCredits } from "./types.raw";
import type { CastMember } from "@/lib/types";

export const CAST_LIMIT = 20;

export function mapCastMember(raw: RawCastMember): CastMember {
  return {
    id: raw.id,
    name: raw.name,
    character: raw.character ?? null,
    profilePath: raw.profile_path,
    order: raw.order,
  };
}

export function mapCast(raw: RawCredits, limit = CAST_LIMIT): CastMember[] {
  return [...raw.cast]
    .sort((a, b) => a.order - b.order)
    .slice(0, limit)
    .map(mapCastMember);
}

export async function getMovieCast(id: string | number): Promise<CastMember[]> {
  return mapCast(await tmdbFetch<RawCredits>(`/movie/${id}/credits`));
}

export async function getTvShowCast(id: string | number): Promise<CastMember[]> {
  return mapCast(await tmdbFetch<RawCredits>(`/tv/${id}/credits`));
}
