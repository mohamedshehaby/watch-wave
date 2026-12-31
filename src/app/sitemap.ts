import type { MetadataRoute } from "next";
import { paths } from "@/app/paths";
import { routing } from "@/i18n/routing";
import { languageAlternates, siteUrl } from "@/lib/metadata";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import { MOVIE_LISTS } from "@/lib/tmdb/movies";
import { TV_LISTS } from "@/lib/tmdb/series";

/**
 * Routes that exist regardless of TMDB.
 *
 * Bare `/movies` and `/series` are deliberately absent: without `?list=` both
 * call `notFound()`, so the `?list=` entries below cover those sections.
 */
const STATIC_PATHS = ["/", "/people", "/trending", "/search", paths.privacy(), paths.terms()];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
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
  //
  // Every page is listed once per language, each entry naming all its language versions (hreflang).
  // Until Arabic is released (src/i18n/release.ts) there are no alternates and only English is listed.
  return Array.from(new Set(routes)).flatMap((route) => {
    const languages = languageAlternates(route);
    if (!languages) return [{ url: `${siteUrl()}${route}`, lastModified }];
    return routing.locales.map((locale) => ({
      url: languages[locale],
      lastModified,
      alternates: { languages },
    }));
  });
}
