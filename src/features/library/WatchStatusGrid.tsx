import React from "react";
import MediaCard from "@/features/media/MediaCard";
import { getDetailsSettled } from "@/lib/tmdb/details";
import type { WatchStatus } from "@prisma/client";

async function WatchStatusGrid({
  items: rows,
  ratingMap = {},
}: {
  items: WatchStatus[];
  ratingMap?: Record<string, number>;
}) {
  const items = await getDetailsSettled(rows, "watch status");

  if (items.length === 0) {
    return <p className="text-white/60">Could not load these titles right now.</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ media }) => (
        <MediaCard
          media={media}
          userRating={ratingMap[`${media.mediaType}:${media.id}`]}
          key={`${media.mediaType}-${media.id}`}
        />
      ))}
    </div>
  );
}

export default WatchStatusGrid;
