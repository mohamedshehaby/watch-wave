import type { Metadata } from "next";
import SeriesDetailsView from "@/features/series/SeriesDetailsView";
import { buildMetadata } from "@/lib/metadata";
import { getTvShowDetails } from "@/lib/tmdb/series";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const show = await getTvShowDetails(id).catch(() => null);
  if (!show) return buildMetadata({ title: "Series" });
  return buildMetadata({
    title: show.title,
    description: show.overview,
    image: show.backdropPath,
  });
}

export default async function SeriesDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SeriesDetailsView id={id} />;
}
