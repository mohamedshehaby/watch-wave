import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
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

  // Validate the raw string first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and resolve the wrong genre.
  if (!/^\d+$/.test(id)) notFound();

  return <GenreGridView mediaType="movie" genreId={Number(id)} page={parsePage(page)} />;
}
