import React from "react";
import MediaCard from "@/features/media/MediaCard";
import { getDetailsSettled } from "@/lib/tmdb/details";
import type { Favorite } from "@prisma/client";

async function FavoritesGrid({
  favorites,
  ratingMap = {},
}: {
  favorites: Favorite[];
  ratingMap?: Record<string, number>;
}) {
  if (favorites.length === 0) {
    return <p className="text-white/60">No favorites yet.</p>;
  }

  const items = await getDetailsSettled(favorites, "favorite");

  if (items.length === 0) {
    return <p className="text-white/60">No favorites yet.</p>;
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
