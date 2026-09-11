import Container from "@/components/Container";
import CastRowSkeleton from "@/features/people/CastRowSkeleton";
import EpisodeHeroSkeleton from "@/features/series/EpisodeHeroSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <EpisodeHeroSkeleton />
      <CastRowSkeleton />
    </Container>
  );
}
