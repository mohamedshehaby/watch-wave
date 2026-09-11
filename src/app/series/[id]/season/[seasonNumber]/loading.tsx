import Container from "@/components/Container";
import EpisodeListSkeleton from "@/features/series/EpisodeListSkeleton";
import SeasonHeroSkeleton from "@/features/series/SeasonHeroSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <SeasonHeroSkeleton />
      <EpisodeListSkeleton />
    </Container>
  );
}
