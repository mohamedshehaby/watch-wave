import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { buildMetadata, SITE_NAME } from "@/lib/metadata";
import { parseId, parsePage } from "@/lib/params";
import { getMovieGenres } from "@/lib/tmdb/genres";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const genreId = parseId(id);
  if (genreId === null) return buildMetadata({ title: "Movies by genre" });

  const genres = await getMovieGenres().catch(() => []);
  const genre = genres.find((g) => g.id === genreId);
  if (!genre) return buildMetadata({ title: "Movies by genre" });

  return buildMetadata({
    title: `${genre.name} Movies`,
    description: `Browse ${genre.name.toLowerCase()} movies on ${SITE_NAME}.`,
  });
}

export default async function MovieGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page } = await searchParams;

  const genreId = parseId(id);
  if (genreId === null) notFound();

  return <GenreGridView mediaType="movie" genreId={genreId} page={parsePage(page)} />;
}
