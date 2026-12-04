import React from "react";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import PosterRow from "@/features/stats/PosterRow";
import { topRated, type RatingRow } from "@/lib/stats";

/** The period's 9s and 10s, straight from the rating rows (they store title and poster), so no TMDB. */
export default function TopRatedRow({ ratings }: { ratings: RatingRow[] }) {
  const top = topRated(ratings);
  if (top.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Your top-rated</Heading>
      <PosterRow
        items={top.map((r) => ({
          key: `${r.mediaType}:${r.tmdbId}`,
          href: r.mediaType === "movie" ? paths.movieDetails(r.tmdbId) : paths.seriesDetails(r.tmdbId),
          title: r.title,
          posterPath: r.posterPath,
          rating: r.value,
        }))}
      />
    </section>
  );
}
