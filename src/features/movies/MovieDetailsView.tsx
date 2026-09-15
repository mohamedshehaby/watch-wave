import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Billboard from "@/components/Billboard";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import RelatedSection from "@/features/media/RelatedSection";
import GenreChips from "@/features/common/GenreChips";
import VideoGrid from "@/features/common/VideoGrid";
import KeyCrew from "@/features/common/KeyCrew";
import CastRow from "@/features/people/CastRow";
import CastRowSkeleton from "@/features/people/CastRowSkeleton";
import { getMovieDetails, getMovieVideos } from "@/lib/tmdb/movies";
import { getMovieCast, getMovieKeyCrew } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";
import DetailFavoriteButton from "@/features/favorites/DetailFavoriteButton";
import ShareButton from "@/features/common/ShareButton";
import { getFavoriteKeys } from "@/lib/actions/favorites";
import MovieFacts from "@/features/movies/MovieFacts";
import CollectionGrid from "@/features/movies/CollectionGrid";
import WatchProviders from "@/features/common/WatchProviders";
import Reviews from "@/features/common/Reviews";
import { getMovieProviders } from "@/lib/tmdb/providers";
import { getMovieReviews } from "@/lib/tmdb/reviews";
import { getCollection } from "@/lib/tmdb/collections";
import RecordRecentlyViewed from "@/features/media/RecordRecentlyViewed";

async function MovieVideos({ id }: { id: string }) {
  return <VideoGrid videos={await getMovieVideos(id)} />;
}

async function MovieCast({ id }: { id: string }) {
  const cast = await getMovieCast(id).catch((e: unknown) => {
    console.warn(`cast unavailable for movie ${id}`, e);
    return [];
  });
  return <CastRow cast={cast} />;
}

async function MovieKeyCrew({ id }: { id: string }) {
  const crew = await getMovieKeyCrew(id).catch((e: unknown) => {
    console.warn(`key crew unavailable for movie ${id}`, e);
    return [];
  });
  return <KeyCrew crew={crew} />;
}

async function MovieProviders({ id }: { id: string }) {
  const providers = await getMovieProviders(id).catch((e: unknown) => {
    console.warn(`watch providers unavailable for movie ${id}`, e);
    return { link: null, flatrate: [], rent: [], buy: [] };
  });
  return <WatchProviders providers={providers} />;
}

async function MovieReviews({ id }: { id: string }) {
  const reviews = await getMovieReviews(id).catch((e: unknown) => {
    console.warn(`reviews unavailable for movie ${id}`, e);
    return [];
  });
  return <Reviews reviews={reviews} />;
}

async function MovieCollection({ collectionId }: { collectionId: number }) {
  const collection = await getCollection(collectionId).catch((e: unknown) => {
    console.warn(`collection unavailable for ${collectionId}`, e);
    return null;
  });
  if (!collection) return null;
  return <CollectionGrid collection={collection} />;
}

async function MovieDetailsView({ id }: { id: string }) {
  const movie = await getMovieDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const favoriteKeys = new Set(
    await getFavoriteKeys().catch((e: unknown) => {
      console.warn(`favorite keys unavailable for movie ${id}`, e);
      return [];
    }),
  );

  return (
    <div className="flex flex-col gap-8 ">
      <RecordRecentlyViewed media={movie} />
      <div className="relative">
        <Billboard media={movie} className="h-[80dvh] " />
        <DetailFavoriteButton
          mediaType="movie"
          tmdbId={movie.id}
          title={movie.title}
          posterPath={movie.posterPath}
          initialIsFavorite={favoriteKeys.has(`movie:${movie.id}`)}
        />
        <div className="absolute right-[4.25rem] top-4 z-20 md:right-[5.25rem] md:top-8">
          <ShareButton title={movie.title} />
        </div>
      </div>

      <Container className="flex flex-col gap-4 lg:gap-12">
        <GenreChips mediaType="movie" names={movie.genres} />

        <MovieFacts movie={movie} />

        <Suspense fallback={null}>
          <MovieKeyCrew id={id} />
        </Suspense>

        <Suspense fallback={<CastRowSkeleton />}>
          <MovieCast id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <MovieVideos id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <MovieProviders id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <MovieReviews id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <RelatedSection mediaType="movie" id={id} />
        </Suspense>

        {movie.collection && (
          <Suspense fallback={null}>
            <MovieCollection collectionId={movie.collection.id} />
          </Suspense>
        )}
      </Container>
    </div>
  );
}

export default MovieDetailsView;
