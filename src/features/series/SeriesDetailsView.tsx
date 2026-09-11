import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Billboard from "@/components/Billboard";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import VideoGrid from "@/features/common/VideoGrid";
import { getSimilarTvShows, getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";
import { TmdbError } from "@/lib/tmdb/client";

async function SeriesVideos({ id }: { id: string }) {
  return <VideoGrid videos={await getTvShowVideos(id)} />;
}

async function SeriesDetailsView({ id }: { id: string }) {
  const show = await getTvShowDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  return (
    <div className="flex flex-col gap-8 ">
      <Billboard media={show} className="h-[80dvh] " />

      <Container className="flex flex-col gap-4 lg:gap-12 ">
        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <SeriesVideos id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarTvShows(id)} title="Similar Tv Shows" />
        </Suspense>
      </Container>
    </div>
  );
}

export default SeriesDetailsView;
