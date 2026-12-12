import React from "react";
import { useTranslations } from "next-intl";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import PosterRow from "@/features/stats/PosterRow";
import type { RatingRow } from "@/lib/stats";

/** The period's newest 9s and 10s, straight from the rating rows (they store title and poster), so no TMDB. */
export default function TopRatedRow({ ratings }: { ratings: RatingRow[] }) {
  const t = useTranslations("stats.page");
  if (ratings.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{t("topRated")}</Heading>
      <PosterRow
        items={ratings.map((r) => ({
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
