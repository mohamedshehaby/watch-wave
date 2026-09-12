import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Billboard from "@/components/Billboard";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import GenreChips from "@/features/common/GenreChips";
import VideoGrid from "@/features/common/VideoGrid";
import CastRow from "@/features/people/CastRow";
import CastRowSkeleton from "@/features/people/CastRowSkeleton";
import SeasonPicker from "@/features/series/SeasonPicker";
import { getSimilarTvShows, getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";
import { getTvShowCast } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";

async function SeriesVideos({ id }: { id: string }) {
  return <VideoGrid videos={await getTvShowVideos(id)} />;
}

async function SeriesCast({ id }: { id: string }) {
  const cast = await getTvShowCast(id).catch((e: unknown) => {
    console.warn(`cast unavailable for tv ${id}`, e);
    return [];
  });
  return <CastRow cast={cast} />;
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
        <GenreChips mediaType="tv" names={show.genres} />

        <SeasonPicker seriesId={id} seasons={show.seasons} />

        <Suspense fallback={<CastRowSkeleton />}>
          <SeriesCast id={id} />
        </Suspense>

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
