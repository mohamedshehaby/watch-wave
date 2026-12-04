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
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  seasons: Season[];
  numberOfEpisodes: number;
  numberOfSeasons: number;
  /** TMDB's `episode_run_time`, first non-zero entry, in minutes; often null. */
  episodeRunTime: number | null;
  tagline: string | null;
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

export interface SeasonDetails extends Season {
  episodes: Episode[];
}

export interface EpisodeDetails extends Episode {
  guestStars: CastMember[];
}
