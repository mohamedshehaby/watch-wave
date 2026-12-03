import { interleave } from "@/lib/interleave";
import type { MediaSummary } from "@/lib/types";
import { getMovies } from "./movies";
import { getTvShows } from "./series";

const SLIDES = 20;

/** Trending movies and series alternating (movie first). One side failing degrades to the other; both failing rethrows the movies error. */
export async function getHomeSliderItems(): Promise<MediaSummary[]> {
  const [movies, shows] = await Promise.allSettled([getMovies("trending"), getTvShows("trending")]);
  if (movies.status === "rejected" && shows.status === "rejected") throw movies.reason;
  if (movies.status === "rejected") console.warn("Home slider: trending movies failed", movies.reason);
  if (shows.status === "rejected") console.warn("Home slider: trending series failed", shows.reason);
  return interleave<MediaSummary, MediaSummary>(
    movies.status === "fulfilled" ? movies.value.items : [],
    shows.status === "fulfilled" ? shows.value.items : [],
    SLIDES,
  );
}
