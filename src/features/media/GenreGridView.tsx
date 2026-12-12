import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import DiscoverFilters from "@/features/media/DiscoverFilters";
import MediaGrid from "@/features/media/MediaGrid";
import { TmdbError } from "@/lib/tmdb/client";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { prefsOf, withServices } from "@/lib/whereToWatch";
import type { DiscoverQuery, MediaType } from "@/lib/types";
import { getTranslations } from "next-intl/server";

/**
 * One genre page of titles. `services=mine` means the viewer's own country and services: resolved here, inside
 * the grid's Suspense, and only when the flag is set, so the common path reads nothing. Signed out, or without
 * services, the flag is ignored. A failed read throws to the route's error.tsx rather than showing an unfiltered
 * grid under a switch that says on.
 */
export async function fetchGenrePage(mediaType: MediaType, genreId: number, query: DiscoverQuery) {
  const watch = query.services ? (withServices(prefsOf(await getCurrentUser())) ?? undefined) : undefined;
  return mediaType === "movie"
    ? discoverMovies({ genreId, ...query, watch })
    : discoverTvShows({ genreId, ...query, watch });
}

async function GenreGridView({
  mediaType,
  genreId,
  query,
}: {
  mediaType: MediaType;
  genreId: number;
  query: DiscoverQuery;
}) {
  const genres = await (mediaType === "movie" ? getMovieGenres() : getTvGenres()).catch(
    (e: unknown) => {
      if (e instanceof TmdbError && e.status === 404) notFound();
      throw e;
    },
  );

  const genre = genres.find((g) => g.id === genreId);
  if (!genre) notFound();

  const t = await getTranslations("media.genre");
  const heading = t(mediaType === "movie" ? "movies.heading" : "series.heading", { genre: genre.name });

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{heading}</h1>

      <DiscoverFilters mediaType={mediaType} genreId={genreId} query={query} />

      {/* Keyed by the whole query so a filter change remounts the grid and its
          Suspense boundary shows the skeleton instead of the stale page. */}
      <Suspense
        key={JSON.stringify(query)}
        fallback={<ListSkeleton itemsNumber={20} />}
      >
        <MediaGrid
          title={heading}
          hideTitle
          fetchItems={() => fetchGenrePage(mediaType, genreId, query)}
          displayCount={21}
          showPagination
          emptyText={t("empty")}
        />
      </Suspense>
    </Container>
  );
}

export default GenreGridView;
