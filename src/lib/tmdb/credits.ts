import { tmdbFetch } from "./client";
import type { RawCastMember, RawCredits, RawCreditsWithCrew, RawCrewMember } from "./types.raw";
import { CREATOR_JOB, CREW_GROUPS } from "@/lib/types";
import type { CastMember, CrewMember } from "@/lib/types";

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

export const KEY_CREW_LIMIT = 6;

/**
 * The crew jobs worth showing for a movie, most important first. Derived from
 * CREW_GROUPS so this list and the headings KeyCrew renders can never disagree;
 * the series-only CREATOR_JOB is filtered out because /movie/{id}/credits never
 * sends it (a series' creators come from /tv/{id}.created_by instead).
 */
export const KEY_CREW_JOBS: string[] = CREW_GROUPS.flatMap((group) => group.jobs).filter(
  (job) => job !== CREATOR_JOB,
);

export function mapCrewMember(raw: RawCrewMember): CrewMember {
  return {
    id: raw.id,
    name: raw.name,
    job: raw.job,
    profilePath: raw.profile_path,
  };
}

/**
 * The three or four names a viewer actually looks for, out of a crew list that
 * routinely runs to 300 entries. Ranks by KEY_CREW_JOBS, keeps one row per
 * person (a writer credited as both "Writer" and "Screenplay" appears once,
 * under the higher-ranking job — Array.prototype.sort is stable, so within a
 * job TMDB's own billing order survives), then caps the list.
 */
export function mapKeyCrew(raw: RawCreditsWithCrew, limit = KEY_CREW_LIMIT): CrewMember[] {
  const ranked = (raw.crew ?? [])
    .filter((member) => KEY_CREW_JOBS.includes(member.job))
    .sort((a, b) => KEY_CREW_JOBS.indexOf(a.job) - KEY_CREW_JOBS.indexOf(b.job));

  const seen = new Set<number>();
  const unique: CrewMember[] = [];
  for (const member of ranked) {
    if (seen.has(member.id)) continue;
    seen.add(member.id);
    unique.push(mapCrewMember(member));
  }
  return unique.slice(0, limit);
}

export async function getMovieKeyCrew(id: string | number): Promise<CrewMember[]> {
  return mapKeyCrew(await tmdbFetch<RawCreditsWithCrew>(`/movie/${id}/credits`));
}
