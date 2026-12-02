import React from "react";
import MediaCard from "@/features/media/MediaCard";
import { getMovieDetails } from "@/lib/tmdb/movies";
import { getTvShowDetails } from "@/lib/tmdb/series";
import type { WatchStatus } from "@prisma/client";
import type { MediaSummary } from "@/lib/types";

// Duplicates FavoritesGrid's allSettled body on purpose (favorites is off limits); fold together in the 5b integration pass.
async function WatchStatusGrid({ items: rows }: { items: WatchStatus[] }) {
  const settled = await Promise.allSettled(
    rows.map((row) =>
      row.mediaType === "movie" ? getMovieDetails(row.tmdbId) : getTvShowDetails(row.tmdbId),
    ),
  );

  const items: MediaSummary[] = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      items.push(result.value);
    } else {
      const row = rows[index];
      console.warn(`watch status ${row.mediaType}:${row.tmdbId} unavailable`, result.reason);
    }
  });

  if (items.length === 0) {
    return <p className="text-white/60">Could not load these titles right now.</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((media) => (
        <MediaCard media={media} key={`${media.mediaType}-${media.id}`} />
      ))}
    </div>
  );
}

export default WatchStatusGrid;
