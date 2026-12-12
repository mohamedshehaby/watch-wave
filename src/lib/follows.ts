import { intlLocale } from "@/i18n/format";
import type { Locale } from "@/i18n/routing";
import { CREATOR_JOB, type MediaType, type PersonCredit } from "@/lib/types";
import { shift } from "@/lib/upcoming";

// Shared by the server actions, the page and the button; a "use server" file can only export async functions.
/** Soft cap per user, counted before the write (a concurrent double submit can overshoot by one). */
export const MAX_FOLLOWS = 200;
/** The feed reads the credits of this many people, the most recently followed. */
export const MAX_FEED_PEOPLE = 50;
/** "Recently released" reaches this many days back; "Coming soon" ends this many days ahead. */
export const RECENT_DAYS = 60;
export const AHEAD_DAYS = 365;

/** A followed person as stored: the snapshot taken when following. */
export type FollowedPerson = {
  personId: number;
  name: string;
  profilePath: string | null;
  knownForDepartment: string | null;
};
export type FollowPerson = Pick<FollowedPerson, "personId" | "name" | "knownForDepartment"> & {
  /**
   * `name` is the name the reasons show; `creditedName` is the person's other name. On an English page
   * `name` is TMDB's English name and `creditedName` the snapshot taken when following; elsewhere `name`
   * is the snapshot, Arabic when they were followed from an Arabic page ("براد بيت"), and `creditedName`
   * TMDB's English name, which TMDB uses for a character played as oneself ("Brad Pitt") in every
   * language. The self-appearance rule checks both.
   */
  creditedName?: string;
};

/**
 * Why a title is in the feed, as a kind for `FollowFeed` to turn into a message, never a sentence.
 * `character` and `job` are TMDB's own strings, which it sends in English in every language.
 */
export type FeedReason =
  | { kind: "created" | "directed" | "written" | "with"; name: string }
  | { kind: "as"; name: string; character: string }
  | { kind: "job"; name: string; job: string };

export type FeedItem = {
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath: string | null;
  date: string;
  /** One per followed person on the title, best role first, then by name. */
  reasons: FeedReason[];
};

// TV genres whose credits are appearances, not work: Talk, News, Reality.
const TV_NOISE_GENRES = new Set([10767, 10763, 10764]);
const DOCUMENTARY = 99;
const SELF_ROLE = /^(self|himself|herself|themselves|themself)\b/i;
const TRAILING_NOTES = /(\s*\([^)]*\))+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// KeyCrew's jobs (CREW_GROUPS), by TMDB's job string rather than the group's label, which is display text.
// Lower is better: a series' creator outranks its episode directors (movies have no Creator), then the
// writing jobs, then cast, then a job in the person's own department.
const KEY_JOBS = new Map<string, { rank: number; kind: "created" | "directed" | "written" }>([
  [CREATOR_JOB, { rank: 0, kind: "created" }],
  ["Director", { rank: 1, kind: "directed" }],
  ["Writer", { rank: 2, kind: "written" }],
  ["Screenplay", { rank: 2, kind: "written" }],
  ["Story", { rank: 2, kind: "written" }],
]);
const CAST_RANK = 3;
const DEPARTMENT_RANK = 4;

// Everything here matches TMDB's English: verified 2026-12-12 on six people's combined credits, `character`,
// `job`, `department` and `genre_ids` are identical under `language=ar-SA` (only titles and the person's
// own name are translated). The feed still reads the rules' input in English (`getFollowCredits`).
function isSelfAppearance(character: string, person: FollowPerson) {
  const played = character.replace(TRAILING_NOTES, "").toLowerCase();
  return (
    SELF_ROLE.test(character) ||
    /archive footage/i.test(character) ||
    [person.name, person.creditedName ?? ""].some((name) => name.trim() !== "" && played === name.trim().toLowerCase())
  );
}

/**
 * Why a credit puts its title in the feed, or null when it does not count. In order: adult credits never
 * count, nor any credit on a TV talk, news or reality series; cast counts unless it is a documentary or a
 * self appearance; crew counts for a key job (Director, Writer, Screenplay, Story, Creator) or a job in the
 * person's own department, so an actor's producer credits never do.
 */
export function creditReason(credit: PersonCredit, person: FollowPerson): { rank: number; reason: FeedReason } | null {
  const { name } = person;
  if (credit.adult) return null;
  if (credit.mediaType === "tv" && credit.genreIds.some((g) => TV_NOISE_GENRES.has(g))) return null;
  if (credit.kind === "cast") {
    const character = credit.character.trim();
    if (credit.genreIds.includes(DOCUMENTARY) || isSelfAppearance(character, person)) return null;
    return { rank: CAST_RANK, reason: character ? { kind: "as", name, character } : { kind: "with", name } };
  }
  const key = KEY_JOBS.get(credit.job);
  if (key) return { rank: key.rank, reason: { kind: key.kind, name } };
  if (person.knownForDepartment && credit.department === person.knownForDepartment) {
    return { rank: DEPARTMENT_RANK, reason: { kind: "job", name, job: credit.job } };
  }
  return null;
}

/**
 * One row per title across every credit and person, each person giving one reason (their best role).
 * Recently released: the RECENT_DAYS before today, newest first. Coming soon: today (TMDB gives no time,
 * so it may not be out yet west of UTC) to AHEAD_DAYS ahead, soonest first. Undated and watched titles are
 * left out. Dates are UTC `YYYY-MM-DD` strings, compared as strings.
 */
export function buildFollowFeed(
  entries: { person: FollowPerson; credits: PersonCredit[] }[],
  watchedKeys: Set<string>,
  today: string,
): { recent: FeedItem[]; soon: FeedItem[] } {
  const from = shift(today, -RECENT_DAYS);
  const until = shift(today, AHEAD_DAYS);
  const titles = new Map<string, { item: Omit<FeedItem, "reasons">; best: Map<number, { rank: number; reason: FeedReason }> }>();

  for (const { person, credits } of entries) {
    if (!person.name.trim()) continue;
    for (const credit of credits) {
      if (!credit.title.trim() || !ISO_DATE.test(credit.date) || credit.date < from || credit.date > until) continue;
      const key = `${credit.mediaType}:${credit.id}`;
      if (watchedKeys.has(key)) continue;
      const found = creditReason(credit, person);
      if (!found) continue;
      let title = titles.get(key);
      if (!title) {
        const { mediaType, id, title: name, posterPath, date } = credit;
        title = { item: { mediaType, id, title: name, posterPath, date }, best: new Map() };
        titles.set(key, title);
      }
      const current = title.best.get(person.personId);
      if (!current || found.rank < current.rank) title.best.set(person.personId, found);
    }
  }

  const items: FeedItem[] = Array.from(titles.values(), ({ item, best }) => ({
    ...item,
    reasons: Array.from(best.values())
      .sort((a, b) => a.rank - b.rank || a.reason.name.localeCompare(b.reason.name))
      .map((r) => r.reason),
  }));
  const byDate = (dir: 1 | -1) => (a: FeedItem, b: FeedItem) =>
    dir * a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.id - b.id;
  return {
    recent: items.filter((i) => i.date < today).sort(byDate(-1)),
    soon: items.filter((i) => i.date >= today).sort(byDate(1)),
  };
}

/** "December 2026" ("ديسمبر 2026" in Arabic), from the UTC date, so the label never shows the month before. */
export function monthLabel(date: string, locale: Locale = "en"): string {
  return new Date(date).toLocaleDateString(intlLocale(locale), { month: "long", year: "numeric", timeZone: "UTC" });
}
