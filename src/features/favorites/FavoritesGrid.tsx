import React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import MediaCard from "@/features/media/MediaCard";
import { getDetailsSettled } from "@/lib/tmdb/details";
import { rememberShownTitles } from "@/lib/titleNames";
import type { Favorite } from "@prisma/client";

async function FavoritesGrid({
  favorites,
  ratingMap = {},
}: {
  favorites: Favorite[];
  ratingMap?: Record<string, number>;
}) {
  const t = await getTranslations("details.favorites");
  if (favorites.length === 0) {
    return <p className="text-ink/60">{t("empty")}</p>;
  }

  const items = await getDetailsSettled(favorites, "favorite");
  // In every order, title order included: /favorites has no pages, so storing the names it shows cannot make a
  // next page skip rows (what `titleOrder` prevents in the paginated grids).
  rememberShownTitles(items.map(({ media }) => media), await getLocale());

  if (items.length === 0) {
    return <p className="text-ink/60">{t("empty")}</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ media }) => (
        <MediaCard
          media={media}
          key={`${media.mediaType}-${media.id}`}
          initialIsFavorite
          refreshOnSave={false}
          seenMark={false}
          userRating={ratingMap[`${media.mediaType}:${media.id}`]}
        />
      ))}
    </div>
  );
}

export default FavoritesGrid;
