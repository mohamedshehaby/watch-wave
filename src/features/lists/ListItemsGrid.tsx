import React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import type { CustomListItem } from "@prisma/client";
import MediaCard from "@/features/media/MediaCard";
import RemoveFromListButton from "@/features/lists/RemoveFromListButton";
import { getDetailsSettled } from "@/lib/tmdb/details";
import { rememberShownTitles } from "@/lib/titleNames";
import type { MediaType } from "@/lib/types";

async function ListItemsGrid({
  listId,
  items: rows,
  titleOrder = false,
}: {
  listId: string;
  items: CustomListItem[];
  /** The page is in title order (`sort=title`): the titles shown are then not stored, see rememberShownTitles. */
  titleOrder?: boolean;
}) {
  const items = await getDetailsSettled(rows, "list item");
  rememberShownTitles(items.map(({ media }) => media), await getLocale(), titleOrder);

  if (items.length === 0) {
    const t = await getTranslations("lists.list");
    return <p className="text-ink/60">{t("loadFailed")}</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ row, media }) => (
        <div key={row.id} className="flex flex-col gap-2">
          <MediaCard media={media} seenMark={false} />
          <RemoveFromListButton
            listId={listId}
            media={{
              mediaType: row.mediaType as MediaType,
              tmdbId: row.tmdbId,
              title: row.title,
              posterPath: row.posterPath,
            }}
          />
        </div>
      ))}
    </div>
  );
}

export default ListItemsGrid;
