"use client";
import React from "react";
import FavoriteButton from "@/features/favorites/FavoriteButton";
import type { MediaType } from "@/lib/types";

interface DetailFavoriteButtonProps {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  initialIsFavorite: boolean;
}

function DetailFavoriteButton(props: DetailFavoriteButtonProps) {
  return (
    <div className="absolute right-4 top-4 z-20 md:right-8 md:top-8">
      <FavoriteButton {...props} size="md" />
    </div>
  );
}

export default DetailFavoriteButton;
