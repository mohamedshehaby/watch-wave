import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";

// Allowed here: /upcoming has no id in its URL, so it can never notFound() (see CLAUDE.md).
export default function Loading() {
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <ListSkeleton itemsNumber={4} />
    </Container>
  );
}
