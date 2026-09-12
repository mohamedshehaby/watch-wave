"use client";
import React, { useState } from "react";
import Heading from "@/components/Heading";
import MediaCard from "@/features/media/MediaCard";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { readRecent } from "@/lib/recent";
import { RECENT_DISPLAY, type RecentItem } from "@/lib/types";

/**
 * Home-page row of the detail pages this browser has opened.
 *
 * Renders nothing until hydrated and nothing when empty, which is what keeps
 * the pixel baseline for a fresh browser context (the visual harness always
 * runs in one) byte-identical to before this row existed.
 *
 * The list is read via a lazy `useState` initializer — it only ever needs to
 * run once per mount — rather than a mount-only effect that calls `setState`,
 * which `react-hooks/set-state-in-effect` flags. (`SearchBox.tsx` hits the
 * same rule but fixes it differently, adjusting state during the render body
 * on every render rather than seeding it once at mount; both are legitimate,
 * rule-satisfying techniques, not the same fix.) On the server `readRecent()`
 * short-circuits to `[]` (no `window`), and `isHydrated` alone keeps that
 * render's output at `null`.
 */
function RecentlyViewed() {
  const isHydrated = useIsHydrated();
  const [items] = useState<RecentItem[]>(() => readRecent());

  if (!isHydrated || items.length === 0) return null;

  return (
    <div className="flex gap-4 flex-col">
      <div className="flex justify-between items-center">
        <Heading as="h2">Recently Viewed</Heading>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 ">
        {items.slice(0, RECENT_DISPLAY).map((media) => (
          <MediaCard media={media} key={`${media.mediaType}-${media.id}`} />
        ))}
      </div>
    </div>
  );
}

export default RecentlyViewed;
