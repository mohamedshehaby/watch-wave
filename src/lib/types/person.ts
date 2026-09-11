import { MediaSummary } from "./common";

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
