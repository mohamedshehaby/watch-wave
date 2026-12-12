import React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import CapNoteLine from "@/features/stats/CapNoteLine";
import PosterRow from "@/features/stats/PosterRow";
import { capNote, formatCount, topSeries, type EpisodeRow, type FetchPlan } from "@/lib/stats";
import type { StatsDetails } from "@/lib/tmdb/statsDetails";
import type { TvShowDetails } from "@/lib/types";

/** Optional section: the period's most watched series, titles and posters from the show details already fetched. */
export default async function TopSeriesSection({
  episodes,
  plan,
  details,
}: {
  episodes: EpisodeRow[];
  plan: FetchPlan;
  details: Promise<StatsDetails>;
}) {
  let top: { show: TvShowDetails; episodes: number }[];
  try {
    top = topSeries(episodes, (await details).shows);
  } catch (error) {
    console.warn("stats top series unavailable", error);
    return null;
  }
  if (top.length === 0) return null;
  const [t, locale] = await Promise.all([getTranslations("stats"), getLocale()]);
  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{t("page.mostWatchedSeries")}</Heading>
      <PosterRow
        items={top.map(({ show, episodes: count }) => ({
          key: String(show.id),
          href: paths.seriesDetails(show.id),
          title: show.title,
          posterPath: show.posterPath,
          caption: t("counts.episodes", { count, formatted: formatCount(count, locale) }),
        }))}
      />
      <CapNoteLine note={capNote(plan, true)} />
    </section>
  );
}
