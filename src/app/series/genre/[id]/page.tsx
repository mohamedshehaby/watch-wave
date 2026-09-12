import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function SeriesGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page } = await searchParams;

  if (!/^\d+$/.test(id)) notFound();

  return <GenreGridView mediaType="tv" genreId={Number(id)} page={parsePage(page)} />;
}
