import React from "react";
import MediaCard from "@/features/media/MediaCard";
import Link from "@/components/Link";
import Pagination from "@/components/Pagination";
import type { MediaSummary, Paginated } from "@/lib/types";
import { getTranslations } from "next-intl/server";

interface MediaGridProps {
  title: string;
  /** Rendered as the heading instead of `title`, for a heading that needs markup (a `<bdi>` name). */
  heading?: React.ReactNode;
  href?: string;
  fetchItems: () => Promise<Paginated<MediaSummary>>;
  displayCount?: number;
  showPagination?: boolean;
  hideTitle?: boolean;
  /** "h1" where the grid's title is the page's title (the ?list= pages). Same classes, so it looks the same. */
  headingLevel?: "h1" | "h2";
  /** Shown instead of an empty grid. */
  emptyText?: string;
  // Intentionally unconsumed by any current call site: infrastructure for a future
  // page that wants personalized per-card favorite state. Not wired into today's
  // ?list=/browse pages so they stay non-personalized and ISR-cacheable.
  favoriteKeys?: Set<string>;
}

async function MediaGrid({
  title, heading, href, fetchItems, displayCount = 4, showPagination = false, hideTitle = false, headingLevel: Level = "h2", emptyText, favoriteKeys,
}: MediaGridProps) {
  const { items, totalPages } = await fetchItems();
  const t = await getTranslations("common.actions");

  return (
    <div className="flex gap-4 flex-col">
      <div className="flex justify-between items-center">
        {!hideTitle &&
          // Heading only takes a string and only draws an h2; these are its classes.
          <Level className="text-ink  text-md md:text-xl lg:text-2xl font-semibold">{heading ?? title}</Level>}
        {href && (
          <Link href={href} underline={"hover"}>
            {t("seeAll")}
          </Link>
        )}
      </div>

      {items.length === 0 && emptyText ? (
        <p className="py-16 text-center text-ink/60">{emptyText}</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 ">
          {items.slice(0, displayCount).map((media, index) => (
            <MediaCard
              media={media}
              key={`${media.title}-${index}`}
              initialIsFavorite={favoriteKeys?.has(`${media.mediaType}:${media.id}`)}
            />
          ))}
        </div>
      )}

      {showPagination && <Pagination total={totalPages} />}
    </div>
  );
}

export default MediaGrid;
