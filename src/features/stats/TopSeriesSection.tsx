import React from "react";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import PosterRow from "@/features/stats/PosterRow";
import { capNote, plural, topSeries, type EpisodeRow, type FetchPlan } from "@/lib/stats";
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
  const note = capNote(plan, true);
  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Most watched series</Heading>
      <PosterRow
        items={top.map(({ show, episodes: count }) => ({
          key: String(show.id),
          href: paths.seriesDetails(show.id),
          title: show.title,
          posterPath: show.posterPath,
          caption: plural(count, "episode"),
        }))}
      />
      {note && <p className="text-sm text-muted">{note}</p>}
    </section>
  );
}
