import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { parseId, parsePage } from "@/lib/params";

export default async function SeriesGenrePage({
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

  return <GenreGridView mediaType="tv" genreId={genreId} page={parsePage(page)} />;
}
