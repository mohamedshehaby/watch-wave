import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <ListSkeleton itemsNumber={8} />
    </Container>
  );
}
