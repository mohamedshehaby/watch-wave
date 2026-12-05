import { MediaSummary, MediaType } from "./common";

export const FILMOGRAPHY_INITIAL = 8;

export interface Person {
  id: number;
  name: string;
  biography: string;
  birthday: string | null;
  deathday: string | null;
  placeOfBirth: string | null;
  profilePath: string | null;
  knownForDepartment: string | null;
}

export interface FilmographyCredit extends MediaSummary {
  character: string | null;
}

export interface Filmography {
  movies: FilmographyCredit[];
  series: FilmographyCredit[];
}

interface PersonCreditBase {
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath: string | null;
  /** A movie's release_date or a series' first_air_date; "" when TMDB has none. */
  date: string;
  genreIds: number[];
  adult: boolean;
}

/** One /person/{id}/combined_credits entry, cast or crew, as the follow feed reads it. */
export type PersonCredit =
  | (PersonCreditBase & { kind: "cast"; character: string })
  | (PersonCreditBase & { kind: "crew"; job: string; department: string });
