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
import HeroLibraryControls from "@/features/library/HeroLibraryControls";
import { getFavoriteKeys } from "@/lib/actions/favorites";
import MovieFacts from "@/features/movies/MovieFacts";
import CollectionGrid from "@/features/movies/CollectionGrid";
import WatchProviders from "@/features/common/WatchProviders";
import Reviews from "@/features/common/Reviews";
import { getMovieProviders } from "@/lib/tmdb/providers";
import { getMovieReviews } from "@/lib/tmdb/reviews";
import { getCollection } from "@/lib/tmdb/collections";
import RecordRecentlyViewed from "@/features/media/RecordRecentlyViewed";
import CertificationBadge from "@/features/common/CertificationBadge";
import ExternalLinks from "@/features/common/ExternalLinks";
import ImageGallery from "@/features/common/ImageGallery";
import KeywordChips from "@/features/common/KeywordChips";
import { getMovieCertification } from "@/lib/tmdb/certifications";
import { getMovieExternalIds } from "@/lib/tmdb/externalIds";
import { getMovieImages } from "@/lib/tmdb/gallery";
import { getMovieKeywords } from "@/lib/tmdb/keywords";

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

async function MovieCertification({ id }: { id: string }) {
  const certification = await getMovieCertification(id).catch((e: unknown) => {
    console.warn(`certification unavailable for movie ${id}`, e);
    return { rating: null, releaseDate: null };
  });
  return <CertificationBadge certification={certification} />;
}

async function MovieLinks({ id, name, homepage }: { id: string; name: string; homepage: string | null }) {
  const links = await getMovieExternalIds(id, homepage).catch((e: unknown) => {
    console.warn(`external links unavailable for movie ${id}`, e);
    return null;
  });
  if (!links) return null;
  return <ExternalLinks links={links} name={name} />;
}

async function MovieGallery({ id, title }: { id: string; title: string }) {
  const images = await getMovieImages(id).catch((e: unknown) => {
    console.warn(`images unavailable for movie ${id}`, e);
    return { backdrops: [], posters: [] };
  });
  return <ImageGallery images={images.backdrops} title={title} />;
}

async function MovieKeywords({ id }: { id: string }) {
  const keywords = await getMovieKeywords(id).catch((e: unknown) => {
    console.warn(`keywords unavailable for movie ${id}`, e);
    return [];
  });
  return <KeywordChips keywords={keywords} mediaType="movie" />;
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
        <HeroLibraryControls
          mediaType="movie"
          tmdbId={movie.id}
          title={movie.title}
          posterPath={movie.posterPath}
        />
        <div className="absolute right-[4.25rem] top-4 z-20 md:right-[5.25rem] md:top-8">
          <ShareButton title={movie.title} />
        </div>
        <DetailFavoriteButton
          mediaType="movie"
          tmdbId={movie.id}
          title={movie.title}
          posterPath={movie.posterPath}
          initialIsFavorite={favoriteKeys.has(`movie:${movie.id}`)}
        />
      </div>

      <Container className="flex flex-col gap-4 lg:gap-12">
        <GenreChips mediaType="movie" names={movie.genres} />

        <MovieFacts
          movie={movie}
          certification={
            <Suspense fallback={null}>
              <MovieCertification id={id} />
            </Suspense>
          }
          links={
            <Suspense fallback={null}>
              <MovieLinks id={id} name={movie.title} homepage={movie.homepage} />
            </Suspense>
          }
        />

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
          <MovieGallery id={id} title={movie.title} />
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

        <Suspense fallback={null}>
          <MovieKeywords id={id} />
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
