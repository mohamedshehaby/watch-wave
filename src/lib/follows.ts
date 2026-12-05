import { CREW_GROUPS, type MediaType, type PersonCredit } from "@/lib/types";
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
export type FollowPerson = Pick<FollowedPerson, "personId" | "name" | "knownForDepartment">;

export type FeedItem = {
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath: string | null;
  date: string;
  /** One per followed person on the title, best role first, then by name. */
  reasons: string[];
};

// TV genres whose credits are appearances, not work: Talk, News, Reality.
const TV_NOISE_GENRES = new Set([10767, 10763, 10764]);
const DOCUMENTARY = 99;
const SELF_ROLE = /^(self|himself|herself|themselves|themself)\b/i;
const TRAILING_NOTES = /(\s*\([^)]*\))+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Lower is better, by CREW_GROUPS label (KeyCrew's). A series' creator outranks its episode directors
// (movies have no Creator), then the writing jobs, then cast, then a job in the person's own department.
const GROUP_RANK: Record<string, number> = { "Created by": 0, "Directed by": 1, "Written by": 2 };
const CAST_RANK = 3;
const DEPARTMENT_RANK = 4;

function isSelfAppearance(character: string, name: string) {
  return (
    SELF_ROLE.test(character) ||
    /archive footage/i.test(character) ||
    character.replace(TRAILING_NOTES, "").toLowerCase() === name.trim().toLowerCase()
  );
}

/**
 * Why a credit puts its title in the feed, or null when it does not count. In order: adult credits never
 * count, nor any credit on a TV talk, news or reality series; cast counts unless it is a documentary or a
 * self appearance; crew counts for a key job (Director, Writer, Screenplay, Story, Creator) or a job in the
 * person's own department, so an actor's producer credits never do.
 */
export function creditReason(credit: PersonCredit, person: FollowPerson): { rank: number; label: string } | null {
  if (credit.adult) return null;
  if (credit.mediaType === "tv" && credit.genreIds.some((g) => TV_NOISE_GENRES.has(g))) return null;
  if (credit.kind === "cast") {
    const character = credit.character.trim();
    if (credit.genreIds.includes(DOCUMENTARY) || isSelfAppearance(character, person.name)) return null;
    return { rank: CAST_RANK, label: character ? `${person.name} as ${character}` : `With ${person.name}` };
  }
  const group = CREW_GROUPS.find((g) => g.jobs.includes(credit.job));
  if (group) return { rank: GROUP_RANK[group.label], label: `${group.label} ${person.name}` };
  if (person.knownForDepartment && credit.department === person.knownForDepartment) {
    return { rank: DEPARTMENT_RANK, label: `${person.name} (${credit.job})` };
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
  const titles = new Map<string, { item: Omit<FeedItem, "reasons">; best: Map<number, { rank: number; label: string; name: string }> }>();

  for (const { person, credits } of entries) {
    if (!person.name.trim()) continue;
    for (const credit of credits) {
      if (!credit.title.trim() || !ISO_DATE.test(credit.date) || credit.date < from || credit.date > until) continue;
      const key = `${credit.mediaType}:${credit.id}`;
      if (watchedKeys.has(key)) continue;
      const reason = creditReason(credit, person);
      if (!reason) continue;
      let title = titles.get(key);
      if (!title) {
        const { mediaType, id, title: name, posterPath, date } = credit;
        title = { item: { mediaType, id, title: name, posterPath, date }, best: new Map() };
        titles.set(key, title);
      }
      const current = title.best.get(person.personId);
      if (!current || reason.rank < current.rank) title.best.set(person.personId, { ...reason, name: person.name });
    }
  }

  const items: FeedItem[] = Array.from(titles.values(), ({ item, best }) => ({
    ...item,
    reasons: Array.from(best.values())
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
      .map((r) => r.label),
  }));
  const byDate = (dir: 1 | -1) => (a: FeedItem, b: FeedItem) =>
    dir * a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.id - b.id;
  return {
    recent: items.filter((i) => i.date < today).sort(byDate(-1)),
    soon: items.filter((i) => i.date >= today).sort(byDate(1)),
  };
}

/** "Directed by A · B as C +2 more": the first two reasons, then a count of the rest. */
export function reasonsLine(reasons: string[]): string {
  const shown = reasons.slice(0, 2).join(" · ");
  return reasons.length > 2 ? `${shown} +${reasons.length - 2} more` : shown;
}

/** "December 2026", from the UTC date, so the label never shows the month before. */
export function monthLabel(date: string): string {
  return new Date(date).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
