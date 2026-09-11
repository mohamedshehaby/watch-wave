import EpisodeView from "@/features/series/EpisodeView";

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
