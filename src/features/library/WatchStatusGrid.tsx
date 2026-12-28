import React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import MediaCard from "@/features/media/MediaCard";
import { getRowDetails, mapSettled } from "@/lib/tmdb/details";
import { getWhereToWatch } from "@/lib/tmdb/providers";
import { rememberShownTitles } from "@/lib/titleNames";
import type { WatchPrefs } from "@/lib/whereToWatch";
import type { WatchStatus } from "@prisma/client";

async function WatchStatusGrid({
  items: rows,
  ratingMap = {},
  prefs = null,
  titleOrder = false,
}: {
  items: WatchStatus[];
  ratingMap?: Record<string, number>;
  /** The user's country and services (Watchlist tab only): each card then shows which of them carry it. */
  prefs?: WatchPrefs | null;
  /** The page is in title order (`sort=title`): the titles shown are then not stored, see rememberShownTitles. */
  titleOrder?: boolean;
}) {
  // One pool of 8 for both lookups; a failed details lookup drops the card, a failed providers one only its badge.
  const items = await mapSettled(
    rows,
    async (row) => {
      const [media, yours] = await Promise.all([
        getRowDetails(row),
        prefs &&
          getWhereToWatch(row.mediaType === "movie" ? "movie" : "tv", row.tmdbId, prefs).then(
            (found) => found.yours,
            (e: unknown) => {
              console.warn(`watch providers ${row.mediaType}:${row.tmdbId} unavailable`, e);
              return null;
            },
          ),
      ]);
      return { media, yours };
    },
    (row) => `watch status ${row.mediaType}:${row.tmdbId}`,
  );

  rememberShownTitles(items.map(({ value }) => value.media), await getLocale(), titleOrder);

  if (items.length === 0) {
    const t = await getTranslations("library.watchlist");
    return <p className="text-ink/60">{t("loadFailed")}</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ value: { media, yours } }) => (
        <MediaCard
          media={media}
          userRating={ratingMap[`${media.mediaType}:${media.id}`]}
          availableOn={yours ?? undefined}
          seenMark={false}
          key={`${media.mediaType}-${media.id}`}
        />
      ))}
    </div>
  );
}

export default WatchStatusGrid;
