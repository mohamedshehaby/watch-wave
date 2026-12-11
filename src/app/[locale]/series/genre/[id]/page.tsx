import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { buildMetadata, SITE_NAME } from "@/lib/metadata";
import { parseId } from "@/lib/params";
import { parseDiscoverQuery } from "@/lib/discoverQuery";
import { getTvGenres } from "@/lib/tmdb/genres";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const genreId = parseId(id);
  if (genreId === null) return buildMetadata({ title: "Series by genre" });

  const genres = await getTvGenres().catch(() => []);
  const genre = genres.find((g) => g.id === genreId);
  if (!genre) return buildMetadata({ title: "Series by genre" });

  return buildMetadata({
    title: `${genre.name} Series`,
    description: `Browse ${genre.name.toLowerCase()} series on ${SITE_NAME}.`,
  });
}

export default async function SeriesGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = parseDiscoverQuery(await searchParams, "tv");

  const genreId = parseId(id);
  if (genreId === null) notFound();

  return <GenreGridView mediaType="tv" genreId={genreId} query={query} />;
}
