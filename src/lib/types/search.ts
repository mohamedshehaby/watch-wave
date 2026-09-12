import type { MovieSummary } from "./movie";
import type { TvShowSummary } from "./series";

export interface PersonSummary {
  id: number;
  name: string;
  profilePath: string | null;
  knownForDepartment: string | null;
  knownFor: string[];
}

export type SearchHit =
  | ({ kind: "movie" } & MovieSummary)
  | ({ kind: "tv" } & TvShowSummary)
  | ({ kind: "person" } & PersonSummary);

/** The order search-result kinds are shown in tabs, and the order
 * `firstNonEmptyKind` checks when defaulting an unset/unknown `?tab=`. */
export const KIND_ORDER: SearchHit["kind"][] = ["movie", "tv", "person"];

export interface HitCounts {
  movie: number;
  tv: number;
  person: number;
}
