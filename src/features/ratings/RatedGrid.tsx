import React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import MediaCard from "@/features/media/MediaCard";
import type { Rating } from "@prisma/client";
import { getDetailsSettled } from "@/lib/tmdb/details";
import { rememberShownTitles } from "@/lib/titleNames";
import RatingBadge from "./RatingBadge";

export default async function RatedGrid({
  rows,
  titleOrder = false,
}: {
  rows: Rating[];
  /** The page is in title order (`sort=title`): the titles shown are then not stored, see rememberShownTitles. */
  titleOrder?: boolean;
}) {
  const t = await getTranslations("details.rated");
  const EMPTY = <p className="text-ink/60">{t("empty")}</p>;
  if (rows.length === 0) return EMPTY;

  const items = (await getDetailsSettled(rows, "rating")).map(({ row, media }) => ({
    media,
    value: row.value,
  }));
  rememberShownTitles(items.map(({ media }) => media), await getLocale(), titleOrder);

  if (items.length === 0) return EMPTY;

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ media, value }) => (
        <div className="relative" key={`${media.mediaType}-${media.id}`}>
          <MediaCard media={media} seenMark={false} />
          <div className="pointer-events-none absolute start-2 top-2 z-20">
            <RatingBadge value={value} />
          </div>
        </div>
      ))}
    </div>
  );
}
