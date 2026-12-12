import React from "react";
import { getTranslations } from "next-intl/server";
import Heading from "@/components/Heading";
import CapNoteLine from "@/features/stats/CapNoteLine";
import GenreBars from "@/features/stats/GenreBars";
import { capNote, genreTitles, rankGenres, type FetchPlan } from "@/lib/stats";
import type { StatsDetails } from "@/lib/tmdb/statsDetails";

/** Optional section: genres of the fetched titles; a TMDB failure warns and renders nothing. */
export default async function GenresSection({ plan, details }: { plan: FetchPlan; details: Promise<StatsDetails> }) {
  let titles: string[][];
  try {
    titles = genreTitles(plan, await details).filter((genres) => genres.length > 0);
  } catch (error) {
    console.warn("stats genres unavailable", error);
    return null;
  }
  if (titles.length === 0) return null;
  const t = await getTranslations("stats.page");
  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{t("favoriteGenres")}</Heading>
      <GenreBars genres={rankGenres(titles)} titles={titles.length} />
      <CapNoteLine note={capNote(plan)} />
    </section>
  );
}
