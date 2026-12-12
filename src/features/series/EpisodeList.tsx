import React from "react";
import { useTranslations } from "next-intl";
import Heading from "@/components/Heading";
import EpisodeCard from "@/features/series/EpisodeCard";
import type { Episode } from "@/lib/types";

function EpisodeList({
  seriesId,
  episodes,
}: {
  seriesId: string | number;
  episodes: Episode[];
}) {
  // An episode numbered 0 (TMDB carries these, typically in season-0
  // Specials) has no page of its own -- EpisodeView rejects it with
  // notFound() -- so it must not be linked to from here.
  const t = useTranslations("series.season");
  const listed = episodes.filter((episode) => episode.episodeNumber >= 1);

  if (listed.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{t("episodesHeading")}</Heading>
      <ul className="flex flex-col gap-4">
        {listed.map((episode) => (
          <li key={episode.id}>
            <EpisodeCard seriesId={seriesId} episode={episode} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default EpisodeList;
