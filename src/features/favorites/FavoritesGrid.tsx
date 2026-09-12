import React from "react";
import MediaCard from "@/features/media/MediaCard";
import { getMovieDetails } from "@/lib/tmdb/movies";
import { getTvShowDetails } from "@/lib/tmdb/series";
import type { Favorite } from "@prisma/client";
import type { MediaSummary } from "@/lib/types";

async function FavoritesGrid({ favorites }: { favorites: Favorite[] }) {
  if (favorites.length === 0) {
    return <p className="text-white/60">No favorites yet.</p>;
  }

  const settled = await Promise.allSettled(
    favorites.map((favorite) =>
      favorite.mediaType === "movie"
        ? getMovieDetails(favorite.tmdbId)
        : getTvShowDetails(favorite.tmdbId),
    ),
  );

  const items: MediaSummary[] = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      items.push(result.value);
    } else {
      const favorite = favorites[index];
      console.warn(`favorite ${favorite.mediaType}:${favorite.tmdbId} unavailable`, result.reason);
    }
  });

  if (items.length === 0) {
    return <p className="text-white/60">No favorites yet.</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((media) => (
        <MediaCard media={media} key={`${media.mediaType}-${media.id}`} initialIsFavorite />
      ))}
    </div>
  );
}

export default FavoritesGrid;
