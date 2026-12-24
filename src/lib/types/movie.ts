import { MediaSummary, ProductionCompany } from "./common";

export interface MovieSummary extends MediaSummary {
  mediaType: "movie";
}

export interface MovieDetails extends MovieSummary {
  originalTitle: string;
  /** How many TMDB votes `rating` averages; optional so hand-built details in tests need not carry it. */
  voteCount?: number;
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  runtime: number | null;
  tagline: string | null;
  collection: { id: number; name: string } | null;
}
