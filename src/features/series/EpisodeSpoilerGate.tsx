"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@heroui/react";
import { usePreferences } from "@/hooks/usePreferences";
import { episodeKey } from "./episodeKey";
import { useEpisodeWatches } from "./useEpisodeWatches";

// The gate hides its neighbours with CSS from its own element, so the card and the page keep the exact
// markup they have without it (signed out, the preference off, a watched episode, or after "Show").
// card: first child of EpisodeCard's root, before the link; hides the link's still and overview.
// page: just before the overview in EpisodeView; hides it and the still at the top of the same <section>.
const HIDE = {
  card: "absolute start-5 top-5 z-10 [&~a_img]:blur-xl [&~a_p]:hidden",
  page: "flex flex-wrap items-center gap-3 [&~p]:hidden [section:has(&)_img]:blur-3xl",
};

/**
 * "Hide spoilers" (/profiles#preferences): an episode the user has not marked watched shows no overview
 * and a blurred still until "Show" (state only, this episode only). Renders nothing until both the
 * preference and the show's watched episodes have loaded, so a user with it off never sees anything hidden.
 */
export default function EpisodeSpoilerGate({
  showId,
  seasonNumber,
  episodeNumber,
  variant,
}: {
  showId: number;
  seasonNumber: number;
  episodeNumber: number;
  variant: "card" | "page";
}) {
  const t = useTranslations("series.client.spoilers");
  const preferences = usePreferences();
  const { ready, watched } = useEpisodeWatches(showId);
  const [shown, setShown] = useState(false);
  // Specials (season 0) cannot be marked watched, so they are never hidden.
  if (!preferences?.hideSpoilers || !ready || shown || seasonNumber < 1 || episodeNumber < 1) return null;
  if (watched.has(episodeKey(seasonNumber, episodeNumber))) return null;

  return (
    <div className={HIDE[variant]} data-spoiler-gate>
      {variant === "page" && <p className="text-sm text-ink/70">{t("hidden")}</p>}
      <Button
        aria-label={t("showEpisode", { number: String(episodeNumber) })}
        onPress={() => setShown(true)}
        size="sm"
        variant="secondary"
      >
        {t("show")}
      </Button>
    </div>
  );
}
