import type { Metadata } from "next";
import Container from "@/components/Container";
import { languageAlternates } from "@/lib/metadata";
import { paths } from "@/app/paths";
import ListSkeleton from "@/components/ListSkeleton";
import BillboardSkeleton from "@/components/BillboardSkeleton";
import { Suspense } from "react";
import MediaGrid from "@/features/media/MediaGrid";
import TrendingRow from "@/features/media/TrendingRow";
import ContinueWatching from "@/features/series/ContinueWatching";
import BecauseYouLiked from "@/features/media/BecauseYouLiked";
import FavoriteGenres from "@/features/media/FavoriteGenres";
import Slider from "@/components/Slider";
import RecentlyViewed from "@/features/media/RecentlyViewed";
import { getHomeSliderItems } from "@/lib/tmdb/homeSlider";
import { getMovies, type MovieListKind } from "@/lib/tmdb/movies";
import { getTvShows, type TvListKind } from "@/lib/tmdb/series";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

// Title and description are the layout's; the home page adds only its language versions.
export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const languages = languageAlternates(paths.home());
  return languages ? { alternates: { canonical: languages[locale] ?? languages["x-default"], languages } } : {};
}

const movieRows = [
  { title: "nowPlayingMovies", kind: "now_playing" },
  { title: "upcomingMovies", kind: "upcoming" },
] as const satisfies readonly { title: string; kind: MovieListKind }[];

const seriesRows = [
  { title: "onTheAirSeries", kind: "on_the_air" },
  { title: "popularSeries", kind: "popular" },
  { title: "airingTodaySeries", kind: "airing_today" },
] as const satisfies readonly { title: string; kind: TvListKind }[];

export default async function HomePage() {
  const t = await getTranslations("common.home");

  return (
    <>
      <h1 className="sr-only">{t("heading")}</h1>
      <Suspense fallback={<BillboardSkeleton />}>
        <Slider fetchItems={getHomeSliderItems} />
      </Suspense>

      <Container className="flex flex-col gap-12">
        <Suspense fallback={null}>
          <ContinueWatching />
        </Suspense>
        <Suspense fallback={null}>
          <BecauseYouLiked />
        </Suspense>
        <Suspense fallback={null}>
          <FavoriteGenres />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <TrendingRow />
        </Suspense>

        <RecentlyViewed />

        {movieRows.map((row) => (
          <Suspense key={row.kind} fallback={<ListSkeleton />}>
            <MediaGrid
              title={t(row.title)}
              href={paths.movies(row.kind)}
              fetchItems={() => getMovies(row.kind)}
            />
          </Suspense>
        ))}

        {seriesRows.map((row) => (
          <Suspense key={row.kind} fallback={<ListSkeleton />}>
            <MediaGrid
              title={t(row.title)}
              href={paths.series(row.kind)}
              fetchItems={() => getTvShows(row.kind)}
            />
          </Suspense>
        ))}
      </Container>
    </>
  );
}
