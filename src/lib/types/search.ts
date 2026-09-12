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
