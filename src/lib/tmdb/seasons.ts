import { requestLocale } from "@/i18n/server";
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

const isBlank = (text: string | null | undefined) => !String(text ?? "").trim();

/**
 * TMDB answers an untranslated season with empty overviews (and, rarely, empty episode names).
 * Fills the season's blank overview and each episode's blank overview and name from the English
 * response, matching episodes by number. Text that is present is never replaced.
 */
export function fillSeasonBlanks(raw: RawSeasonDetails, english: RawSeasonDetails): RawSeasonDetails {
  const byNumber = new Map(english.episodes.map((e) => [e.episode_number, e]));
  return {
    ...raw,
    overview: isBlank(raw.overview) ? english.overview : raw.overview,
    episodes: raw.episodes.map((episode) => {
      const fallback = byNumber.get(episode.episode_number);
      if (!fallback) return episode;
      return {
        ...episode,
        overview: isBlank(episode.overview) ? fallback.overview : episode.overview,
        name: isBlank(episode.name) ? fallback.name : episode.name,
      };
    }),
  };
}

const hasBlanks = (raw: RawSeasonDetails) =>
  isBlank(raw.overview) || raw.episodes.some((e) => isBlank(e.overview) || isBlank(e.name));

/**
 * `fillBlanks` is for the season and episode pages only: on a non-English page with any blank text,
 * one English request for the same season fills every blank in it (at most one extra request per
 * page view; a failed fallback keeps the blanks). Every other caller (Continue Watching, stats)
 * reads numbers and dates, so it leaves the default and never makes a second request.
 */
export async function getSeasonDetails(
  seriesId: string | number,
  seasonNumber: string | number,
  fillBlanks = false,
): Promise<SeasonDetails> {
  const path = `/tv/${seriesId}/season/${seasonNumber}`;
  const raw = await tmdbFetch<RawSeasonDetails>(path);
  if (!fillBlanks || !hasBlanks(raw) || (await requestLocale()) === "en") return mapSeasonDetails(raw);
  const english = await tmdbFetch<RawSeasonDetails>(path, { language: "en-US" }).catch(() => null);
  return mapSeasonDetails(english ? fillSeasonBlanks(raw, english) : raw);
}

/**
 * The episode page fetches its season too: an episode's blank overview or name is taken from the
 * season's entry (already filled by `getSeasonDetails(..., true)`), so it costs no request.
 */
export function withSeasonText<T extends Episode>(episode: T, season: Pick<SeasonDetails, "episodes">): T {
  const inSeason = season.episodes.find((e) => e.episodeNumber === episode.episodeNumber);
  if (!inSeason) return episode;
  return {
    ...episode,
    overview: isBlank(episode.overview) ? inSeason.overview : episode.overview,
    name: isBlank(episode.name) ? inSeason.name : episode.name,
  };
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
