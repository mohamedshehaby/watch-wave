import type { Metadata } from "next";
import MovieDetailsView from "@/features/movies/MovieDetailsView";
import { paths } from "@/app/paths";
import { buildMetadata } from "@/lib/metadata";
import { getMovieDetails } from "@/lib/tmdb/movies";
import { getTranslations } from "next-intl/server";

// Cached for everyone and rebuilt at most once a day (TMDB's data is cached that long too): no path is built
// ahead of time, each is rendered on its first visit and then served from the cache. Nothing rendered here
// may read the session, cookies, headers or `searchParams`: that would silently make the route dynamic again.
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; locale: string }>;
}): Promise<Metadata> {
  const { id, locale } = await params;
  // Never throws: a TMDB 404 (or any other failure) yields generic metadata
  // and the page body below is what turns the missing movie into a real 404.
  const movie = await getMovieDetails(id).catch(() => null);
  if (!movie) return buildMetadata({ title: (await getTranslations("details.meta"))("movieFallback"), locale });
  return buildMetadata({
    title: movie.title,
    description: movie.overview,
    image: movie.backdropPath,
    path: paths.movieDetails(movie.id),
    locale,
  });
}

export default async function MovieDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MovieDetailsView id={id} />;
}
