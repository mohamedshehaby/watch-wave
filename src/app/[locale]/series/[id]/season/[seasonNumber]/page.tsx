import type { Metadata } from "next";
import SeasonView from "@/features/series/SeasonView";
import { buildMetadata } from "@/lib/metadata";
import { parseId } from "@/lib/params";
import { getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string }>;
}): Promise<Metadata> {
  const { id, seasonNumber } = await params;
  const parsed = parseId(seasonNumber);
  if (parsed === null) return buildMetadata({ title: "Season" });

  const [show, season] = await Promise.all([
    getTvShowDetails(id).catch(() => null),
    getSeasonDetails(id, parsed).catch(() => null),
  ]);
  if (!show || !season) return buildMetadata({ title: "Season" });

  return buildMetadata({
    title: `${show.title} — ${season.name}`,
    description: season.overview || show.overview,
    image: show.backdropPath,
  });
}

export default async function SeasonPage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string }>;
}) {
  const { id, seasonNumber } = await params;
  return <SeasonView seriesId={id} seasonNumber={seasonNumber} />;
}
