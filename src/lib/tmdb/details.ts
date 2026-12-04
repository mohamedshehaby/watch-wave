import { getMovieDetails } from "./movies";
import { getTvShowDetails } from "./series";
import type { MovieDetails, TvShowDetails } from "@/lib/types";

type Row = { mediaType: string; tmdbId: number };
type Details = MovieDetails | TvShowDetails;

const CONCURRENCY = 8;

// Fetches details for each library row, at most CONCURRENCY at a time (a library can hold hundreds of
// rows); a failed lookup is warned about once and dropped.
export async function getDetailsSettled<R extends Row>(
  rows: R[],
  what: string,
): Promise<{ row: R; media: Details }[]> {
  const settled = new Array<PromiseSettledResult<Details>>(rows.length);
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const i = next++;
      const row = rows[i];
      try {
        const value = await (row.mediaType === "movie"
          ? getMovieDetails(row.tmdbId)
          : getTvShowDetails(row.tmdbId));
        settled[i] = { status: "fulfilled", value };
      } catch (reason) {
        settled[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker));
  const out: { row: R; media: Details }[] = [];
  settled.forEach((result, i) => {
    const row = rows[i];
    if (result.status === "fulfilled") out.push({ row, media: result.value });
    else console.warn(`${what} ${row.mediaType}:${row.tmdbId} unavailable`, result.reason);
  });
  return out;
}
