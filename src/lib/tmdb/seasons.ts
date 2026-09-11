import { tmdbFetch } from "./client";
import { mapCastMember } from "./credits";
import type { RawEpisode, RawEpisodeDetails, RawSeasonDetails } from "./types.raw";
import type { Episode, EpisodeDetails, SeasonDetails } from "@/lib/types";

export const GUEST_STAR_LIMIT = 12;

export function mapEpisode(raw: RawEpisode): Episode {
  return {
    id: raw.id,
    name: raw.name,
    overview: raw.overview,
    episodeNumber: raw.episode_number,
    seasonNumber: raw.season_number,
    airDate: raw.air_date,
    runtime: raw.runtime,
    stillPath: raw.still_path,
    rating: raw.vote_average,
  };
}

export function mapSeasonDetails(raw: RawSeasonDetails): SeasonDetails {
  const episodes = [...raw.episodes]
    .sort((a, b) => a.episode_number - b.episode_number)
    .map(mapEpisode);

  return {
    id: raw.id,
    name: raw.name,
    overview: raw.overview,
    seasonNumber: raw.season_number,
    // TMDB's season response has no episode_count; the array is the source of truth.
    episodeCount: episodes.length,
    airDate: raw.air_date,
    posterPath: raw.poster_path,
    episodes,
  };
}

export function mapEpisodeDetails(
  raw: RawEpisodeDetails,
  limit = GUEST_STAR_LIMIT,
): EpisodeDetails {
  return {
    ...mapEpisode(raw),
    guestStars: [...(raw.guest_stars ?? [])]
      .sort((a, b) => a.order - b.order)
      .slice(0, limit)
      .map(mapCastMember),
  };
}

export async function getSeasonDetails(
  seriesId: string | number,
  seasonNumber: string | number,
): Promise<SeasonDetails> {
  return mapSeasonDetails(
    await tmdbFetch<RawSeasonDetails>(`/tv/${seriesId}/season/${seasonNumber}`),
  );
}

export async function getEpisodeDetails(
  seriesId: string | number,
  seasonNumber: string | number,
  episodeNumber: string | number,
): Promise<EpisodeDetails> {
  return mapEpisodeDetails(
    await tmdbFetch<RawEpisodeDetails>(
      `/tv/${seriesId}/season/${seasonNumber}/episode/${episodeNumber}`,
    ),
  );
}
