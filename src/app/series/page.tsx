import { notFound } from "next/navigation";
import { Suspense } from "react";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { getTvShows, isTvListKind } from "@/lib/tmdb/series";
import { listTitle } from "@/lib/utils";
import { parsePage } from "@/lib/params";

async function SeriesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; list?: string }>;
}) {
  const { page: pageParam, list } = await searchParams;
  const page = parsePage(pageParam);

  if (!list || !isTvListKind(list)) notFound();

  return (
    <Container className="flex flex-col gap-12">
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={listTitle(list)}
          fetchItems={() => getTvShows(list, page)}
          displayCount={21}
          showPagination={true}
        />
      </Suspense>
    </Container>
  );
}

export default SeriesPage;
