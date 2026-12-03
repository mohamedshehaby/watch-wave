import Container from "@/components/Container";
import { paths } from "@/app/paths";
import ListSkeleton from "@/components/ListSkeleton";
import BillboardSkeleton from "@/components/BillboardSkeleton";
import { Suspense } from "react";
import MediaGrid from "@/features/media/MediaGrid";
import TrendingRow from "@/features/media/TrendingRow";
import ContinueWatching from "@/features/series/ContinueWatching";
import BecauseYouLiked from "@/features/media/BecauseYouLiked";
import Slider from "@/components/Slider";
import RecentlyViewed from "@/features/media/RecentlyViewed";
import { getHomeSliderItems } from "@/lib/tmdb/homeSlider";
import { getMovies, type MovieListKind } from "@/lib/tmdb/movies";
import { getTvShows, type TvListKind } from "@/lib/tmdb/series";

export const dynamic = "force-dynamic";

const movieRows: { title: string; kind: MovieListKind }[] = [
  { title: "Now Playing Movies", kind: "now_playing" },
  { title: "Upcoming Movies", kind: "upcoming" },
];

const seriesRows: { title: string; kind: TvListKind }[] = [
  { title: "On The Air Series", kind: "on_the_air" },
  { title: "Popular Series", kind: "popular" },
  { title: "Airing Today Series", kind: "airing_today" },
];

export default async function HomePage() {
  return (
    <>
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

        <Suspense fallback={<ListSkeleton />}>
          <TrendingRow />
        </Suspense>

        <RecentlyViewed />

        {movieRows.map((row) => (
          <Suspense key={row.kind} fallback={<ListSkeleton />}>
            <MediaGrid
              title={row.title}
              href={paths.movies(row.kind)}
              fetchItems={() => getMovies(row.kind)}
            />
          </Suspense>
        ))}

        {seriesRows.map((row) => (
          <Suspense key={row.kind} fallback={<ListSkeleton />}>
            <MediaGrid
              title={row.title}
              href={paths.series(row.kind)}
              fetchItems={() => getTvShows(row.kind)}
            />
          </Suspense>
        ))}
      </Container>
    </>
  );
}
