/**
 * A credited crew member. `job` is TMDB's raw job string for movies
 * ("Director" | "Writer" | "Screenplay" | "Story") and the literal
 * `CREATOR_JOB` for a series' `created_by` entries, which TMDB sends with no
 * job of their own — one type covers both so `KeyCrew` has a single input.
 */
export interface CrewMember {
  id: number;
  name: string;
  job: string;
  profilePath: string | null;
}

/** A TV network (`/tv/{id}.networks`). Consumed by sub-project C's NetworkRow. */
export interface Network {
  id: number;
  name: string;
  logoPath: string | null;
}

export interface CrewGroup {
  label: string;
  jobs: string[];
}

/** The synthetic job given to a series' `created_by` entries. */
export const CREATOR_JOB = "Creator";

/**
 * The crew `KeyCrew` renders, one heading per group, in this order. This is
 * the single source of truth for both halves of the feature: `credits.ts`
 * derives the jobs it asks TMDB for from this list, so the fetch side and the
 * render side can never drift apart.
 */
export const CREW_GROUPS: CrewGroup[] = [
  { label: "Directed by", jobs: ["Director"] },
  { label: "Written by", jobs: ["Writer", "Screenplay", "Story"] },
  { label: "Created by", jobs: [CREATOR_JOB] },
];
