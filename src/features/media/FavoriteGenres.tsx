import React from "react";
import { getTranslations } from "next-intl/server";
import MediaGrid from "@/features/media/MediaGrid";
import { getPreferences } from "@/lib/actions/preferences";
import { getRatingMap } from "@/lib/actions/ratings";
import { getWatchedKeys } from "@/lib/actions/watchStatus";
import { currentUserId } from "@/lib/auth/currentUserId";
import { ROW_SIZE } from "@/lib/becauseYouLiked";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import type { MediaSummary, MediaType } from "@/lib/types";

type Row = { mediaType: MediaType; items: MediaSummary[] };

/** Optional home-page section: any failure renders nothing (pattern: BecauseYouLiked). */
async function loadRows(): Promise<Row[]> {
  try {
    if (!(await currentUserId())) return [];
    const { movieGenreIds, tvGenreIds } = await getPreferences();
    if (movieGenreIds.length === 0 && tvGenreIds.length === 0) return [];

    // One discover call per type that has genres (any of them), and the titles the user is done with.
    const [ratingMap, watched, ...pages] = await Promise.all([
      getRatingMap(),
      getWatchedKeys(),
      movieGenreIds.length ? discoverMovies({ genreId: movieGenreIds }) : null,
      tvGenreIds.length ? discoverTvShows({ genreId: tvGenreIds }) : null,
    ]);
    const done = new Set([...Object.keys(ratingMap), ...watched]);
    return (["movie", "tv"] as const).flatMap((mediaType, i) => {
      const items = (pages[i]?.items ?? [])
        .filter((item) => !done.has(`${item.mediaType}:${item.id}`))
        .slice(0, ROW_SIZE);
      // A short row is hidden, like BecauseYouLiked's.
      return items.length < ROW_SIZE ? [] : [{ mediaType, items }];
    });
  } catch (e) {
    console.warn("favorite-genre rows unavailable for the home page", e);
    return [];
  }
}

/** Signed in with favourite genres saved (/profiles#preferences): a row of unseen titles per media type. */
async function FavoriteGenres() {
  const rows = await loadRows();
  if (rows.length === 0) return null;
  const t = await getTranslations("media.home");
  return (
    <>
      {rows.map(({ mediaType, items }) => (
        <MediaGrid
          key={mediaType}
          title={t(mediaType === "movie" ? "favoriteGenresMovies" : "favoriteGenresSeries")}
          fetchItems={() => Promise.resolve({ items, page: 1, totalPages: 1, totalResults: items.length })}
        />
      ))}
    </>
  );
}

export default FavoriteGenres;
