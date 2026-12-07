import type { MediaSummary, MediaType, MovieDetails, TvShowDetails, WatchProvider } from "@/lib/types";

/** /pick: one suggestion from the user's own Watchlist. Pure, client-safe rules; PickView does the reading. */

/** "I have this long", in minutes: a movie's runtime, or one episode of a series. */
export const PICK_TIMES = [30, 60, 90, 120] as const;
export type PickTime = (typeof PICK_TIMES)[number];

/** Longest overview sent to the browser: every match travels with the page, up to 200 of them. */
const OVERVIEW_MAX = 280;

export interface PickQuery {
  type?: MediaType;
  time?: PickTime;
  /** A TMDB genre name, not an id: details carry names, and a name shared by movies and series covers both. */
  genre?: string;
  services?: "mine";
}

/** One title, with only what the card shows. */
export interface PickTitle extends Omit<MediaSummary, "releaseDate"> {
  year: string;
  /** Minutes: the movie's, or a typical episode's; null when TMDB doesn't know. */
  runtime: number | null;
  /** The user's services that carry it; null without services, or when the lookup failed. */
  yours: WatchProvider[] | null;
}

/** Invalid values are dropped one by one; of a repeated param the first value counts. */
export function parsePickQuery(raw: Record<string, string | string[] | undefined>): PickQuery {
  const first = (name: string) => [raw[name]].flat()[0];
  const query: PickQuery = {};
  const type = first("type");
  if (type === "movie" || type === "tv") query.type = type;
  const time = PICK_TIMES.find((minutes) => String(minutes) === first("time"));
  if (time) query.time = time;
  const genre = first("genre");
  if (genre && genre.length <= 50) query.genre = genre; // PickView drops one no candidate has
  if (first("services") === "mine") query.services = "mine";
  return query;
}

/** Compares UTC dates; an undated title counts as not released. */
export function isReleased(media: { releaseDate: string }, today: string): boolean {
  return media.releaseDate !== "" && media.releaseDate <= today;
}

export function toPickTitle(media: MovieDetails | TvShowDetails, yours: WatchProvider[] | null): PickTitle {
  const { mediaType, id, title, overview, posterPath, backdropPath, rating, genres } = media;
  // TMDB leaves episode_run_time empty for most newer series; the last aired episode's length stands in.
  const runtime = media.mediaType === "movie" ? media.runtime : (media.episodeRunTime ?? media.lastEpisodeRuntime);
  return {
    mediaType, id, title, posterPath, backdropPath, rating, genres,
    overview: overview.length > OVERVIEW_MAX ? `${overview.slice(0, OVERVIEW_MAX).replace(/\s+\S*$/, "")}…` : overview,
    year: media.releaseDate.slice(0, 4),
    runtime: runtime || null,
    yours,
  };
}

/** An unknown runtime only fails a time filter; an unknown availability only fails `services`. */
export function matchesPick(title: PickTitle, { type, time, genre, services }: PickQuery): boolean {
  return (
    (!type || title.mediaType === type) &&
    (!time || (title.runtime !== null && title.runtime <= time)) &&
    (!genre || title.genres.includes(genre)) &&
    (!services || !!title.yours?.length)
  );
}

/** The genres to offer: those of the candidates of the chosen type, A to Z. */
export function pickGenres(titles: PickTitle[], type?: MediaType): string[] {
  return Array.from(new Set(titles.filter((t) => matchesPick(t, { type })).flatMap((t) => t.genres))).sort();
}

/** Fisher-Yates, on a copy. Server only: shuffling during a client render would be a hydration mismatch. */
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const pickKey = (title: { mediaType: MediaType; id: number }) => `${title.mediaType}:${title.id}`;

export interface PickState {
  current: PickTitle | null;
  /** Keys shown in this round, the current one included. */
  seen: string[];
}

export function firstPick(titles: PickTitle[]): PickState {
  return titles.length > 0 ? { current: titles[0], seen: [pickKey(titles[0])] } : { current: null, seen: [] };
}

/** The titles "Pick another" can move to. */
export function otherPicks(current: PickTitle | null, titles: PickTitle[]): PickTitle[] {
  return titles.filter((t) => !current || pickKey(t) !== pickKey(current));
}

/**
 * The next title not shown yet; once all were, a new round, never starting with the current one. Goes by key,
 * not position: after "Mark as watched" the page refreshes with a new shuffle that lacks the current title.
 */
export function nextPick(state: PickState, titles: PickTitle[]): PickState {
  const others = otherPicks(state.current, titles);
  if (others.length === 0) return state;
  const fresh = others.find((t) => !state.seen.includes(pickKey(t)));
  const next = fresh ?? others[0];
  return { current: next, seen: fresh ? [...state.seen, pickKey(next)] : [pickKey(next)] };
}
