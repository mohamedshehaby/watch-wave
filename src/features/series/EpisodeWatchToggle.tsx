"use client";
import { useTranslations } from "next-intl";
import { Button, Checkbox } from "@heroui/react";
import { episodeKey } from "./episodeKey";
import { useEpisodeWatches } from "./useEpisodeWatches";

type Props = {
  showId: number;
  seasonNumber: number;
  episodeNumber: number;
  variant: "card" | "page";
};

export default function EpisodeWatchToggle({ showId, seasonNumber, episodeNumber, variant }: Props) {
  const t = useTranslations("series.client.toggle");
  const { ready, watched, setEpisode } = useEpisodeWatches(showId);
  if (!ready || seasonNumber < 1 || episodeNumber < 1) return null;
  const isWatched = watched.has(episodeKey(seasonNumber, episodeNumber));

  if (variant === "card") {
    return (
      <Checkbox
        aria-label={t("card", { number: episodeNumber })}
        isSelected={isWatched}
        onChange={(next) => setEpisode(seasonNumber, episodeNumber, next)}
      >
        {/* Content is the clickable label (the root is a div): pad it to a 32px tap target, margin keeps the 16px box in place. */}
        <Checkbox.Content className="-m-2 p-2">
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
        </Checkbox.Content>
      </Checkbox>
    );
  }
  return (
    <Button
      variant={isWatched ? "primary" : "secondary"}
      onPress={() => setEpisode(seasonNumber, episodeNumber, !isWatched)}
    >
      {isWatched ? t("markUnwatched") : t("markWatched")}
    </Button>
  );
}
