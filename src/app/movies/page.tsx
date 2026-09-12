import { notFound } from "next/navigation";
import { Suspense } from "react";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { getMovies, isMovieListKind } from "@/lib/tmdb/movies";
import { listTitle } from "@/lib/utils";
import { parsePage } from "@/lib/params";

async function MoviesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; list?: string }>;
}) {
  const { page: pageParam, list } = await searchParams;
  const page = parsePage(pageParam);

  if (!list || !isMovieListKind(list)) notFound();

  return (
    <Container className="flex flex-col gap-12">
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={listTitle(list)}
          fetchItems={() => getMovies(list, page)}
          displayCount={21}
          showPagination={true}
        />
      </Suspense>
    </Container>
  );
}

export default MoviesPage;
