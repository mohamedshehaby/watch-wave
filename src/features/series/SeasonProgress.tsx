"use client";
import { useTranslations } from "next-intl";
import { Button, ProgressBar } from "@heroui/react";
import { episodeKey } from "./episodeKey";
import { todayIso } from "@/lib/utils";
import { airedEpisodes, type AirableEpisode } from "./nextEpisode";
import { useEpisodeWatches } from "./useEpisodeWatches";

type Props = { showId: number; seasonNumber: number; seasonAirDate: string | null; episodes: AirableEpisode[] };

export default function SeasonProgress({ showId, seasonNumber, seasonAirDate, episodes }: Props) {
  const t = useTranslations("series.client.progress");
  const { ready, watched, isPending, setSeason } = useEpisodeWatches(showId);
  const listed = episodes.filter((e) => e.episodeNumber >= 1);
  if (!ready || seasonNumber < 1 || listed.length === 0) return null;

  const isWatched = (e: AirableEpisode) => watched.has(episodeKey(seasonNumber, e.episodeNumber));
  const m = listed.length;
  const n = listed.filter(isWatched).length;
  const today = todayIso();
  const aired = airedEpisodes(listed, today, seasonAirDate);
  const allDone = n > 0 && aired.every(isWatched);

  return (
    <div data-season-progress className="flex flex-col gap-3">
      <ProgressBar aria-label={t("episodesWatched", { watched: n, total: m })} value={n} maxValue={m} size="sm">
        <ProgressBar.Track>
          <ProgressBar.Fill />
        </ProgressBar.Track>
      </ProgressBar>
      <div className="flex flex-wrap items-center gap-4">
        <span className="text-sm text-white/60">{t("watched", { watched: n, total: m })}</span>
        <Button
          size="sm"
          variant="secondary"
          isDisabled={!allDone && aired.length === 0}
          aria-disabled={isPending || undefined}
          onPress={() => {
            if (isPending) return;
            if (allDone) setSeason(seasonNumber, listed.map((e) => e.episodeNumber), false);
            else setSeason(seasonNumber, aired.map((e) => e.episodeNumber), true);
          }}
        >
          {allDone ? t("markSeasonUnwatched") : t("markSeasonWatched")}
        </Button>
      </div>
    </div>
  );
}
