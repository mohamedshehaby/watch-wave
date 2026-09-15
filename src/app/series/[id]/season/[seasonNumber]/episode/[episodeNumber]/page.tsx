import type { Metadata } from "next";
import EpisodeView from "@/features/series/EpisodeView";
import { buildMetadata } from "@/lib/metadata";
import { parseId } from "@/lib/params";
import { getEpisodeDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string; episodeNumber: string }>;
}): Promise<Metadata> {
  const { id, seasonNumber, episodeNumber } = await params;
  const season = parseId(seasonNumber);
  const number = parseId(episodeNumber);
  if (season === null || number === null) return buildMetadata({ title: "Episode" });

  const [show, episode] = await Promise.all([
    getTvShowDetails(id).catch(() => null),
    getEpisodeDetails(id, season, number).catch(() => null),
  ]);
  if (!show || !episode) return buildMetadata({ title: "Episode" });

  return buildMetadata({
    title: `${show.title} — S${season}E${number} ${episode.name}`,
    description: episode.overview || show.overview,
    image: show.backdropPath,
  });
}

export default async function EpisodePage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string; episodeNumber: string }>;
}) {
  const { id, seasonNumber, episodeNumber } = await params;
  return (
    <EpisodeView seriesId={id} seasonNumber={seasonNumber} episodeNumber={episodeNumber} />
  );
}
