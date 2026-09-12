import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <ListSkeleton itemsNumber={20} />
    </Container>
  );
}
