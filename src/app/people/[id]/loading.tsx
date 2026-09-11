import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import PersonHeroSkeleton from "@/features/people/PersonHeroSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <PersonHeroSkeleton />
      <ListSkeleton itemsNumber={4} />
    </Container>
  );
}
