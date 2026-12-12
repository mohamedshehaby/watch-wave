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

/**
 * TMDB's departments (`known_for_department`, a crew credit's `department`), which it sends in English
 * in every language, as message keys under `common.departments` (the person pages and the search palette).
 */
const DEPARTMENT_KEYS = {
  Acting: "acting",
  Art: "art",
  Camera: "camera",
  "Costume & Make-Up": "costume",
  Creator: "creator",
  Crew: "crew",
  Directing: "directing",
  Editing: "editing",
  Lighting: "lighting",
  Production: "production",
  Sound: "sound",
  "Visual Effects": "visualEffects",
  Writing: "writing",
} as const;
export type DepartmentKey = (typeof DEPARTMENT_KEYS)[keyof typeof DEPARTMENT_KEYS];

/** The message key for a department, or null for a value TMDB adds later (shown as sent). */
export function departmentKey(department: string | null): DepartmentKey | null {
  return department !== null && Object.hasOwn(DEPARTMENT_KEYS, department)
    ? DEPARTMENT_KEYS[department as keyof typeof DEPARTMENT_KEYS]
    : null;
}
