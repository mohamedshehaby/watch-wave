import React from "react";
import { paths } from "@/app/paths";
import MediaGrid from "@/features/media/MediaGrid";
import { getTrendingMedia } from "@/lib/tmdb/trending";
import { getTranslations } from "next-intl/server";

/**
 * Optional section (spec §4): the home page must still render if TMDB's
 * trending endpoint is down, so this catches, warns and renders nothing.
 * The page is fetched here rather than inside MediaGrid so "no items" can
 * mean "no section" instead of "a heading above an empty grid"; MediaGrid
 * then receives the already-resolved page as its thunk.
 */
async function TrendingRow() {
  const page = await getTrendingMedia("movie", "week").catch((e: unknown) => {
    console.warn("trending row unavailable for the home page", e);
    return null;
  });

  if (!page || page.items.length === 0) return null;
  const t = await getTranslations("common.home");

  return (
    <MediaGrid
      title={t("trendingThisWeek")}
      href={paths.trending({ type: "movie", window: "week" })}
      fetchItems={() => Promise.resolve(page)}
    />
  );
}

export default TrendingRow;
