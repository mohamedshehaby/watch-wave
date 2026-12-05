import { getMovieDetails } from "./movies";
import { getTvShowDetails } from "./series";
import type { MovieDetails, TvShowDetails } from "@/lib/types";

type Row = { mediaType: string; tmdbId: number };
type Details = MovieDetails | TvShowDetails;

const CONCURRENCY = 8;

// Runs `fn` over every item, at most `concurrency` at a time (a library can hold hundreds of rows), and keeps
// input order; a failure is warned about once (`<describe(item)> unavailable`) and dropped.
export async function mapSettled<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
  describe: (item: T) => string,
  concurrency = CONCURRENCY,
): Promise<{ item: T; value: R }[]> {
  const settled = new Array<PromiseSettledResult<R>>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        settled[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        settled[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  const out: { item: T; value: R }[] = [];
  settled.forEach((result, i) => {
    if (result.status === "fulfilled") out.push({ item: items[i], value: result.value });
    else console.warn(`${describe(items[i])} unavailable`, result.reason);
  });
  return out;
}

// One library row's details.
export function getRowDetails(row: Row): Promise<Details> {
  return row.mediaType === "movie" ? getMovieDetails(row.tmdbId) : getTvShowDetails(row.tmdbId);
}

// Fetches details for each library row through mapSettled.
export async function getDetailsSettled<R extends Row>(
  rows: R[],
  what: string,
): Promise<{ row: R; media: Details }[]> {
  const out = await mapSettled<R, Details>(rows, getRowDetails, (row) => `${what} ${row.mediaType}:${row.tmdbId}`);
  return out.map(({ item, value }) => ({ row: item, media: value }));
}
