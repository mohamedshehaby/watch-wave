"use client";
import { useTranslations } from "next-intl";
import type { Season } from "@/lib/types";
import { useEpisodeWatches } from "./useEpisodeWatches";

type Props = { showId: number; seasons: Pick<Season, "seasonNumber" | "episodeCount">[] };

export default function SeriesProgress({ showId, seasons }: Props) {
  const t = useTranslations("series.client.progress");
  const { ready, watched } = useEpisodeWatches(showId);
  const countable = seasons.filter((s) => s.seasonNumber > 0);
  const total = countable.reduce((sum, s) => sum + s.episodeCount, 0);
  const inShow = new Set(countable.map((s) => String(s.seasonNumber)));
  const count = Array.from(watched).filter((k) => inShow.has(k.split(":")[0])).length;
  const n = Math.min(count, total);
  if (!ready || n < 1) return null;
  return (
    <p data-series-progress className="text-sm text-white/60">
      {t("episodesWatched", { watched: n, total })}
    </p>
  );
}
