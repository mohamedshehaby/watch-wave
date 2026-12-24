"use client";
import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import FavoriteButton from "@/features/favorites/FavoriteButton";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { loadTitleState } from "@/features/library/titleState";
import type { MediaType } from "@/lib/types";

interface DetailFavoriteButtonProps {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
}

/**
 * The detail pages are cached and identical for every visitor, so the server always renders the empty
 * heart and a signed-in visitor's own state is read here. Signed out there is no request.
 */
function DetailFavoriteButton(props: DetailFavoriteButtonProps) {
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const queryKey = ["favorite", user?.id, props.mediaType, props.tmdbId];
  const { data } = useQuery({
    queryKey,
    queryFn: async () =>
      (await loadTitleState(queryClient, props.mediaType, props.tmdbId, user?.id ?? ""))?.favorite ?? false,
    enabled: Boolean(user),
    refetchOnWindowFocus: true, // see StatusControls
  });
  // A disabled query still returns cached data: nothing of a signed-out visitor's is known.
  const known = user ? data : undefined;

  return (
    <div className="absolute end-4 top-4 z-20 md:end-8 md:top-8">
      <FavoriteButton
        {...props}
        initialIsFavorite={known ?? false}
        onSaved={async (saved) => {
          // A read still in flight started before this write and would bring the old state back.
          await queryClient.cancelQueries({ queryKey });
          queryClient.setQueryData(queryKey, saved);
        }}
        size="md"
      />
    </div>
  );
}

export default DetailFavoriteButton;
