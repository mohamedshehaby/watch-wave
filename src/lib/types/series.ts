import { CastMember, MediaSummary, ProductionCompany } from "./common";
import { CrewMember, Network } from "./crew";

export interface TvShowSummary extends MediaSummary {
  mediaType: "tv";
}

export interface Season {
  id: number;
  name: string;
  overview: string;
  seasonNumber: number;
  episodeCount: number;
  airDate: string | null;
  posterPath: string | null;
}

export interface TvShowDetails extends TvShowSummary {
  originalTitle: string;
  /** How many TMDB votes `rating` averages; optional so hand-built details in tests need not carry it. */
  voteCount?: number;
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  seasons: Season[];
  numberOfEpisodes: number;
  numberOfSeasons: number;
  /** TMDB's `episode_run_time`, first non-zero entry, in minutes; often null. */
  episodeRunTime: number | null;
  /** The last aired regular episode's length in minutes, or null. One episode, so a finale can run long. */
  lastEpisodeRuntime: number | null;
  tagline: string | null;
  status: string;
  lastEpisode: EpisodeAiring | null;
  nextEpisode: EpisodeAiring | null;
  creators: CrewMember[];
  networks: Network[];
}

export interface Episode {
  id: number;
  name: string;
  overview: string;
  episodeNumber: number;
  seasonNumber: number;
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
  rating: number;
}

/** TMDB's last_episode_to_air / next_episode_to_air, regular seasons only. */
export type EpisodeAiring = Pick<Episode, "seasonNumber" | "episodeNumber" | "name" | "airDate" | "stillPath">;

export interface SeasonDetails extends Season {
  episodes: Episode[];
}

export interface EpisodeDetails extends Episode {
  guestStars: CastMember[];
}
