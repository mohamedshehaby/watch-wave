import type { MetadataRoute } from "next";
import { paths } from "@/app/paths";
import { siteUrl } from "@/lib/metadata";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import { MOVIE_LISTS } from "@/lib/tmdb/movies";
import { TV_LISTS } from "@/lib/tmdb/series";

/**
 * Routes that exist regardless of TMDB.
 *
 * `/trending` (sub-project A) and `/people` (sub-project B) are listed here
 * per spec section 3.3 even though D merges first, so the sitemap is complete
 * the moment the integration branch is whole. Nothing ships to production
 * from D alone — program/discovery-polish only reaches main after A, B and C
 * have merged.
 */
const STATIC_PATHS = ["/", "/movies", "/series", "/people", "/trending", "/search"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const lastModified = new Date();

  // The genre catalogue is an optional input: a TMDB outage must degrade the
  // sitemap to its static routes, never fail the request.
  const [movieGenres, tvGenres] = await Promise.all([
    getMovieGenres().catch((e: unknown) => {
      console.warn("movie genre catalogue unavailable for the sitemap", e);
      return [];
    }),
    getTvGenres().catch((e: unknown) => {
      console.warn("tv genre catalogue unavailable for the sitemap", e);
      return [];
    }),
  ]);

  const routes = [
    ...STATIC_PATHS,
    ...Object.keys(MOVIE_LISTS).map((kind) => paths.movies(kind)),
    ...Object.keys(TV_LISTS).map((kind) => paths.series(kind)),
    ...movieGenres.map((genre) => paths.movieGenre(genre.id)),
    ...tvGenres.map((genre) => paths.seriesGenre(genre.id)),
  ];

  // Dedupe defensively: TMDB has been known to repeat a genre id across the
  // movie and tv catalogues, and paths.* could collide if a list kind is ever
  // added twice.
  return Array.from(new Set(routes)).map((route) => ({
    url: `${base}${route}`,
    lastModified,
  }));
}
