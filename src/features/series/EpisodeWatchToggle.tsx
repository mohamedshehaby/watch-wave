"use client";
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
  const { ready, watched, setEpisode } = useEpisodeWatches(showId);
  if (!ready || seasonNumber < 1 || episodeNumber < 1) return null;
  const isWatched = watched.has(episodeKey(seasonNumber, episodeNumber));

  if (variant === "card") {
    return (
      <Checkbox
        aria-label={`Mark episode ${episodeNumber} as watched`}
        isSelected={isWatched}
        onChange={(next) => setEpisode(seasonNumber, episodeNumber, next)}
      >
        <Checkbox.Content>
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
      aria-pressed={isWatched}
      onPress={() => setEpisode(seasonNumber, episodeNumber, !isWatched)}
    >
      {isWatched ? "Watched" : "Mark as watched"}
    </Button>
  );
}
