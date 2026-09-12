import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { TmdbError } from "@/lib/tmdb/client";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import type { MediaType } from "@/lib/types";

async function GenreGridView({
  mediaType,
  genreId,
  page,
}: {
  mediaType: MediaType;
  genreId: number;
  page: number;
}) {
  const genres = await (mediaType === "movie" ? getMovieGenres() : getTvGenres()).catch(
    (e: unknown) => {
      if (e instanceof TmdbError && e.status === 404) notFound();
      throw e;
    },
  );

  const genre = genres.find((g) => g.id === genreId);
  if (!genre) notFound();

  const heading = `${genre.name} ${mediaType === "movie" ? "Movies" : "Series"}`;

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">{heading}</h1>
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={heading}
          hideTitle
          fetchItems={() =>
            mediaType === "movie"
              ? discoverMovies({ genreId, page })
              : discoverTvShows({ genreId, page })
          }
          displayCount={21}
          showPagination
        />
      </Suspense>
    </Container>
  );
}

export default GenreGridView;
