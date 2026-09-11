import React from "react";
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
  if (episodes.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Episodes</Heading>
      <ul className="flex flex-col gap-4">
        {episodes.map((episode) => (
          <li key={episode.id}>
            <EpisodeCard seriesId={seriesId} episode={episode} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default EpisodeList;
