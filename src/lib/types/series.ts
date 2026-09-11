import { MediaSummary, ProductionCompany } from "./common";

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
  tagline: string | null;
}
