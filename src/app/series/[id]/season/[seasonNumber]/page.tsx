import SeasonView from "@/features/series/SeasonView";

export default async function SeasonPage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string }>;
}) {
  const { id, seasonNumber } = await params;
  return <SeasonView seriesId={id} seasonNumber={seasonNumber} />;
}
