import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { parseDiscoverQuery } from "@/lib/discoverQuery";

export default async function SeriesGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = parseDiscoverQuery(await searchParams, "tv");

  // D replaces this with @/lib/params (parseId).
  if (!/^\d+$/.test(id)) notFound();

  return <GenreGridView mediaType="tv" genreId={Number(id)} query={query} />;
}
