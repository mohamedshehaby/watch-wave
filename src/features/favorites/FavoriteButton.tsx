"use client";
import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { FaHeart, FaRegHeart } from "react-icons/fa6";
import { paths } from "@/app/paths";
import { localizeHref, toLocale } from "@/i18n/href";
import { cn } from "@/lib/utils";
import { toggleFavorite } from "@/lib/actions/favorites";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import type { MediaType } from "@/lib/types";

// Every card has a heart, and the sign-in form (four forms and their validation) is needed only after a
// signed-out click: its code is fetched then, not with the page.
// If that fetch fails (a flaky network), the sign-in page itself, by a full load, instead of an error page.
const AuthModal = dynamic(
  () =>
    import("@/features/auth/AuthModal").catch(() => {
      authModalOwner = null; // if the full load is cancelled, the next heart click must still work
      window.location.assign(localizeHref(paths.auth(), toLocale(document.documentElement.lang)));
      return { default: () => null };
    }),
  { ssr: false },
);
// The heart whose sign-in dialog is open or on its way: a second heart clicked meanwhile must not stack another.
let authModalOwner: object | null = null;

interface FavoriteButtonProps {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  initialIsFavorite: boolean;
  size?: "sm" | "md";
  /** Off on /favorites, where a refresh would drop a just-un-hearted card (no undo, focus lost). */
  refreshOnSave?: boolean;
  /** The state the server confirmed, for a caller that keeps it in a cache. */
  onSaved?: (isFavorite: boolean) => void;
}

const SIZE_CLASSES: Record<NonNullable<FavoriteButtonProps["size"]>, string> = {
  sm: "size-8 text-base",
  md: "size-11 text-xl",
};

interface MutationContext {
  previous: boolean;
}

function FavoriteButton({
  mediaType, tmdbId, title, posterPath, initialIsFavorite, size = "sm", refreshOnSave = true, onSaved,
}: FavoriteButtonProps) {
  const router = useRouter();
  const t = useTranslations("details.client.favorite");
  const saveFailedToast = useSaveFailedToast();
  const [isFavorite, setIsFavorite] = useState(initialIsFavorite);
  // The detail hero learns the user's own state after the first render: follow the prop when it changes
  // (React's "adjust state when a prop changes"), without a remount, so the button keeps its focus.
  const [seenInitial, setSeenInitial] = useState(initialIsFavorite);
  if (seenInitial !== initialIsFavorite) {
    setSeenInitial(initialIsFavorite);
    setIsFavorite(initialIsFavorite);
  }
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  // Mounted on first need and kept, so closing it animates and hands focus back as before.
  const [wantsAuthModal, setWantsAuthModal] = useState(false);
  const [self] = useState(() => ({}));
  const setAuthModal = (open: boolean) => {
    if (open && authModalOwner && authModalOwner !== self) return;
    authModalOwner = open ? self : null;
    if (open) setWantsAuthModal(true);
    setIsAuthModalOpen(open);
  };
  useEffect(
    () => () => {
      if (authModalOwner === self) authModalOwner = null;
    },
    [self],
  );

  const { mutate, isPending } = useMutation({
    mutationKey: ["favorites"],
    // The wanted state travels with the request, so a click made before the real state was known can only
    // add a favorite, never remove one the user could not see.
    mutationFn: (want: boolean) => toggleFavorite({ mediaType, tmdbId, title, posterPath, want }),
    onMutate: (want): MutationContext => {
      const previous = isFavorite;
      setIsFavorite(want);
      return { previous };
    },
    onSuccess: (result, _vars, context) => {
      if ("error" in result) {
        setIsFavorite(context.previous);
        setAuthModal(true);
        return;
      }
      setIsFavorite(result.isFavorite);
      onSaved?.(result.isFavorite);
      if (refreshOnSave) router.refresh();
    },
    onError: (_error, _vars, context) => {
      if (context) setIsFavorite(context.previous);
      saveFailedToast();
    },
  });

  const label = isFavorite ? t("remove") : t("add");

  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-disabled={isPending || undefined}
        onClick={() => {
          if (isPending) return;
          mutate(!isFavorite);
        }}
        className={cn(
          "flex items-center justify-center rounded-full bg-black/50 text-white transition hover:bg-black/70 aria-disabled:cursor-not-allowed aria-disabled:opacity-70",
          SIZE_CLASSES[size],
        )}
      >
        {isFavorite ? <FaHeart className="text-accent" /> : <FaRegHeart />}
      </button>
      {wantsAuthModal && <AuthModal isOpen={isAuthModalOpen} onOpenChange={setAuthModal} />}
    </>
  );
}

export default FavoriteButton;
