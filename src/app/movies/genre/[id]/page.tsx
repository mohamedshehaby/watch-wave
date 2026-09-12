import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { parseDiscoverQuery } from "@/lib/discoverQuery";

export default async function MovieGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = parseDiscoverQuery(await searchParams, "movie");

  // Validate the raw string first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and resolve the wrong genre.
  // D replaces this with @/lib/params (parseId).
  if (!/^\d+$/.test(id)) notFound();

  return <GenreGridView mediaType="movie" genreId={Number(id)} query={query} />;
}
