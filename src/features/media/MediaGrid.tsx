import React from "react";
import MediaCard from "@/features/media/MediaCard";
import Link from "@/components/Link";
import Pagination from "@/components/Pagination";
import Heading from "@/components/Heading";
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
  /** Shown instead of an empty grid. */
  emptyText?: string;
  // Intentionally unconsumed by any current call site: infrastructure for a future
  // page that wants personalized per-card favorite state. Not wired into today's
  // ?list=/browse pages so they stay non-personalized and ISR-cacheable.
  favoriteKeys?: Set<string>;
}

async function MediaGrid({
  title, heading, href, fetchItems, displayCount = 4, showPagination = false, hideTitle = false, emptyText, favoriteKeys,
}: MediaGridProps) {
  const { items, totalPages } = await fetchItems();
  const t = await getTranslations("common.actions");

  return (
    <div className="flex gap-4 flex-col">
      <div className="flex justify-between items-center">
        {!hideTitle &&
          (heading ? (
            // Heading only takes a string; these are its h2 classes.
            <h2 className="text-white  text-md md:text-xl lg:text-2xl font-semibold">{heading}</h2>
          ) : (
            <Heading as="h2">{title}</Heading>
          ))}
        {href && (
          <Link href={href} underline={"hover"}>
            {t("seeAll")}
          </Link>
        )}
      </div>

      {items.length === 0 && emptyText ? (
        <p className="py-16 text-center text-white/60">{emptyText}</p>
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
