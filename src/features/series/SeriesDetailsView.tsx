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
import SeasonPicker from "@/features/series/SeasonPicker";
import SeriesProgress from "@/features/series/SeriesProgress";
import { getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";
import { getTvShowCast } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";
import DetailFavoriteButton from "@/features/favorites/DetailFavoriteButton";
import ShareButton from "@/features/common/ShareButton";
import HeroLibraryControls from "@/features/library/HeroLibraryControls";
import { getFavoriteKeys } from "@/lib/actions/favorites";
import SeriesFacts from "@/features/series/SeriesFacts";
import WatchProviders from "@/features/common/WatchProviders";
import Reviews from "@/features/common/Reviews";
import { getTvShowProviders } from "@/lib/tmdb/providers";
import { getTvShowReviews } from "@/lib/tmdb/reviews";
import RecordRecentlyViewed from "@/features/media/RecordRecentlyViewed";
import CertificationBadge from "@/features/common/CertificationBadge";
import ExternalLinks from "@/features/common/ExternalLinks";
import ImageGallery from "@/features/common/ImageGallery";
import KeywordChips from "@/features/common/KeywordChips";
import { getTvContentRating } from "@/lib/tmdb/certifications";
import { getTvExternalIds } from "@/lib/tmdb/externalIds";
import { getTvImages } from "@/lib/tmdb/gallery";
import { getTvKeywords } from "@/lib/tmdb/keywords";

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

async function SeriesProviders({ id }: { id: string }) {
  const providers = await getTvShowProviders(id).catch((e: unknown) => {
    console.warn(`watch providers unavailable for tv ${id}`, e);
    return { link: null, flatrate: [], rent: [], buy: [] };
  });
  return <WatchProviders providers={providers} />;
}

async function SeriesReviews({ id }: { id: string }) {
  const reviews = await getTvShowReviews(id).catch((e: unknown) => {
    console.warn(`reviews unavailable for tv ${id}`, e);
    return [];
  });
  return <Reviews reviews={reviews} />;
}

async function SeriesCertification({ id }: { id: string }) {
  const certification = await getTvContentRating(id).catch((e: unknown) => {
    console.warn(`content rating unavailable for tv ${id}`, e);
    return { rating: null, releaseDate: null };
  });
  return <CertificationBadge certification={certification} />;
}

async function SeriesLinks({ id, name, homepage }: { id: string; name: string; homepage: string | null }) {
  const links = await getTvExternalIds(id, homepage).catch((e: unknown) => {
    console.warn(`external links unavailable for tv ${id}`, e);
    return null;
  });
  if (!links) return null;
  return <ExternalLinks links={links} name={name} />;
}

async function SeriesGallery({ id, title }: { id: string; title: string }) {
  const images = await getTvImages(id).catch((e: unknown) => {
    console.warn(`images unavailable for tv ${id}`, e);
    return { backdrops: [], posters: [] };
  });
  return <ImageGallery images={images.backdrops} title={title} />;
}

async function SeriesKeywords({ id }: { id: string }) {
  const keywords = await getTvKeywords(id).catch((e: unknown) => {
    console.warn(`keywords unavailable for tv ${id}`, e);
    return [];
  });
  return <KeywordChips keywords={keywords} mediaType="tv" />;
}

async function SeriesDetailsView({ id }: { id: string }) {
  const show = await getTvShowDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const favoriteKeys = new Set(
    await getFavoriteKeys().catch((e: unknown) => {
      console.warn(`favorite keys unavailable for tv ${id}`, e);
      return [];
    }),
  );

  return (
    <div className="flex flex-col gap-8 ">
      <RecordRecentlyViewed media={show} />
      <div className="relative">
        <Billboard media={show} className="h-[80dvh] " />
        <HeroLibraryControls
          mediaType="tv"
          tmdbId={show.id}
          title={show.title}
          posterPath={show.posterPath}
        />
        <div className="absolute right-[4.25rem] top-4 z-20 md:right-[5.25rem] md:top-8">
          <ShareButton title={show.title} />
        </div>
        <DetailFavoriteButton
          mediaType="tv"
          tmdbId={show.id}
          title={show.title}
          posterPath={show.posterPath}
          initialIsFavorite={favoriteKeys.has(`tv:${show.id}`)}
        />
      </div>

      <Container className="flex flex-col gap-4 lg:gap-12 ">
        <GenreChips mediaType="tv" names={show.genres} />

        <SeriesFacts
          show={show}
          certification={
            <Suspense fallback={null}>
              <SeriesCertification id={id} />
            </Suspense>
          }
          links={
            <Suspense fallback={null}>
              <SeriesLinks id={id} name={show.title} homepage={show.homepage} />
            </Suspense>
          }
        />

        <KeyCrew crew={show.creators} />

        <SeriesProgress showId={show.id} seasons={show.seasons} />

        <SeasonPicker seriesId={id} seasons={show.seasons} />

        <Suspense fallback={<CastRowSkeleton />}>
          <SeriesCast id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <SeriesVideos id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <SeriesGallery id={id} title={show.title} />
        </Suspense>

        <Suspense fallback={null}>
          <SeriesProviders id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <SeriesReviews id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <RelatedSection mediaType="tv" id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <SeriesKeywords id={id} />
        </Suspense>
      </Container>
    </div>
  );
}

export default SeriesDetailsView;
