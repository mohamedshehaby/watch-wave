import { getMovieDetails } from "./movies";
import { getTvShowDetails } from "./series";
import type { MediaSummary } from "@/lib/types";

type Row = { mediaType: string; tmdbId: number };

// Fetches details for each library row in parallel; a failed lookup is warned about once and dropped.
export async function getDetailsSettled<R extends Row>(
  rows: R[],
  what: string,
): Promise<{ row: R; media: MediaSummary }[]> {
  const settled = await Promise.allSettled(
    rows.map((row) =>
      row.mediaType === "movie" ? getMovieDetails(row.tmdbId) : getTvShowDetails(row.tmdbId),
    ),
  );
  const out: { row: R; media: MediaSummary }[] = [];
  settled.forEach((result, i) => {
    const row = rows[i];
    if (result.status === "fulfilled") out.push({ row, media: result.value });
    else console.warn(`${what} ${row.mediaType}:${row.tmdbId} unavailable`, result.reason);
  });
  return out;
}
