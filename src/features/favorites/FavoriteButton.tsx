"use client";
import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FaHeart, FaRegHeart } from "react-icons/fa6";
import { cn } from "@/lib/utils";
import { toggleFavorite } from "@/lib/actions/favorites";
import AuthModal from "@/features/auth/AuthModal";
import type { MediaType } from "@/lib/types";

interface FavoriteButtonProps {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  initialIsFavorite: boolean;
  size?: "sm" | "md";
}

const SIZE_CLASSES: Record<NonNullable<FavoriteButtonProps["size"]>, string> = {
  sm: "size-8 text-base",
  md: "size-11 text-xl",
};

interface MutationContext {
  previous: boolean;
}

function FavoriteButton({
  mediaType, tmdbId, title, posterPath, initialIsFavorite, size = "sm",
}: FavoriteButtonProps) {
  const [isFavorite, setIsFavorite] = useState(initialIsFavorite);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const { mutate, isPending } = useMutation({
    mutationKey: ["favorites"],
    mutationFn: () => toggleFavorite({ mediaType, tmdbId, title, posterPath }),
    onMutate: (): MutationContext => {
      const previous = isFavorite;
      setIsFavorite(!previous);
      return { previous };
    },
    onSuccess: (result, _vars, context) => {
      if ("error" in result) {
        setIsFavorite(context.previous);
        setIsAuthModalOpen(true);
        return;
      }
      setIsFavorite(result.isFavorite);
    },
    onError: (_error, _vars, context) => {
      if (context) setIsFavorite(context.previous);
    },
  });

  const label = isFavorite ? "Remove from favorites" : "Add to favorites";

  return (
    <>
      <button
        type="button"
        aria-pressed={isFavorite}
        aria-label={label}
        disabled={isPending}
        onClick={() => mutate()}
        className={cn(
          "flex items-center justify-center rounded-full bg-black/50 text-white transition hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-70",
          SIZE_CLASSES[size],
        )}
      >
        {isFavorite ? <FaHeart className="text-accent" /> : <FaRegHeart />}
      </button>
      <AuthModal isOpen={isAuthModalOpen} onOpenChange={setIsAuthModalOpen} />
    </>
  );
}

export default FavoriteButton;
