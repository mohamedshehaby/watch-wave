import { MediaSummary, ProductionCompany } from "./common";

export interface MovieSummary extends MediaSummary {
  mediaType: "movie";
}

export interface MovieDetails extends MovieSummary {
  originalTitle: string;
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  runtime: number | null;
  tagline: string | null;
  collection: { id: number; name: string } | null;
}
