import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Billboard from "@/components/Billboard";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import VideoGrid from "@/features/common/VideoGrid";
import { getMovieDetails, getMovieVideos, getSimilarMovies } from "@/lib/tmdb/movies";
import { TmdbError } from "@/lib/tmdb/client";

async function MovieVideos({ id }: { id: string }) {
  return <VideoGrid videos={await getMovieVideos(id)} />;
}

async function MovieDetailsView({ id }: { id: string }) {
  const movie = await getMovieDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  return (
    <div className="flex flex-col gap-8 ">
      <Billboard media={movie} className="h-[80dvh] " />

      <Container className="flex flex-col gap-4 lg:gap-12">
        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <MovieVideos id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarMovies(id)} title="Similar Movies" />
        </Suspense>
      </Container>
    </div>
  );
}

export default MovieDetailsView;
