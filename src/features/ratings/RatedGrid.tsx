import React from "react";
import MediaCard from "@/features/media/MediaCard";
import { getRatings } from "@/lib/actions/ratings";
import { getMovieDetails } from "@/lib/tmdb/movies";
import { getTvShowDetails } from "@/lib/tmdb/series";
import type { MediaSummary } from "@/lib/types";
import RatingBadge from "./RatingBadge";

const EMPTY = <p className="text-white/60">You haven&apos;t rated anything yet.</p>;

// Duplicates FavoritesGrid's allSettled/warn loop (favorites folder is off limits); extract in the 5b pass.
export default async function RatedGrid() {
  const rows = await getRatings();
  if (rows.length === 0) return EMPTY;

  const settled = await Promise.allSettled(
    rows.map((row) =>
      row.mediaType === "movie" ? getMovieDetails(row.tmdbId) : getTvShowDetails(row.tmdbId),
    ),
  );

  const items: { media: MediaSummary; value: number }[] = [];
  settled.forEach((result, index) => {
    const row = rows[index];
    if (result.status === "fulfilled") {
      items.push({ media: result.value, value: row.value });
    } else {
      console.warn(`rating ${row.mediaType}:${row.tmdbId} unavailable`, result.reason);
    }
  });

  if (items.length === 0) return EMPTY;

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ media, value }) => (
        <div className="relative" key={`${media.mediaType}-${media.id}`}>
          <MediaCard media={media} />
          <div className="pointer-events-none absolute left-2 top-2 z-20">
            <RatingBadge value={value} />
          </div>
        </div>
      ))}
    </div>
  );
}
