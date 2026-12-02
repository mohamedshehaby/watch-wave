"use client";
import type { Season } from "@/lib/types";
import { useEpisodeWatches } from "./useEpisodeWatches";

type Props = { showId: number; seasons: Pick<Season, "seasonNumber" | "episodeCount">[] };

export default function SeriesProgress({ showId, seasons }: Props) {
  const { ready, watched } = useEpisodeWatches(showId);
  const total = seasons.reduce((sum, s) => (s.seasonNumber > 0 ? sum + s.episodeCount : sum), 0);
  const n = Math.min(watched.size, total);
  if (!ready || n < 1) return null;
  return (
    <p data-series-progress className="text-sm text-white/60">
      {`${n} of ${total} episodes watched`}
    </p>
  );
}
