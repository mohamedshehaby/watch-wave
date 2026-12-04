import { mapSettled } from "./details";
import { getMovieDetails } from "./movies";
import { getTvShowDetails } from "./series";
import { getSeasonDetails } from "./seasons";
import { seasonKey, type FetchPlan } from "@/lib/stats";
import type { Episode, MovieDetails, TvShowDetails } from "@/lib/types";

export type StatsDetails = {
  movies: Map<number, MovieDetails>;
  shows: Map<number, TvShowDetails>;
  seasons: Map<string, Episode[]>;
};

type Task =
  | { kind: "movie"; id: number }
  | { kind: "tv"; id: number }
  | { kind: "season"; showId: number; seasonNumber: number };

type Found =
  | { kind: "movie"; id: number; movie: MovieDetails }
  | { kind: "tv"; id: number; show: TvShowDetails }
  | { kind: "season"; key: string; episodes: Episode[] };

async function run(task: Task): Promise<Found> {
  if (task.kind === "movie") return { kind: "movie", id: task.id, movie: await getMovieDetails(task.id) };
  if (task.kind === "tv") return { kind: "tv", id: task.id, show: await getTvShowDetails(task.id) };
  const season = await getSeasonDetails(task.showId, task.seasonNumber);
  return { kind: "season", key: seasonKey(task.showId, task.seasonNumber), episodes: season.episodes };
}

const describeTask = (task: Task) =>
  task.kind === "season" ? `stats season ${task.showId}:${task.seasonNumber}` : `stats ${task.kind}:${task.id}`;

/** Every TMDB lookup one /stats plan needs, in one pool of 8 through the 24h cache; failures are dropped. */
export async function getStatsDetails(plan: FetchPlan): Promise<StatsDetails> {
  const tasks: Task[] = [
    ...plan.movies.map((id) => ({ kind: "movie" as const, id })),
    ...plan.shows.map((id) => ({ kind: "tv" as const, id })),
    ...plan.seasons.map((s) => ({ kind: "season" as const, ...s })),
  ];
  const out: StatsDetails = { movies: new Map(), shows: new Map(), seasons: new Map() };
  for (const { value } of await mapSettled(tasks, run, describeTask)) {
    if (value.kind === "movie") out.movies.set(value.id, value.movie);
    else if (value.kind === "tv") out.shows.set(value.id, value.show);
    else out.seasons.set(value.key, value.episodes);
  }
  return out;
}
