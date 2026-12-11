"use client";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Heading from "@/components/Heading";
import { useTranslations } from "next-intl";
import MediaCard from "@/features/media/MediaCard";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { getRecentViews } from "@/lib/actions/recentViews";
import { RECENT_VIEWS_QUERY_KEY, readRecent } from "@/lib/recent";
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
 *
 * Signed in, the row shows the account's synced history from the server and
 * never the local list (not while it loads, not after it fails). Like the
 * recorder, the row waits on the session round trip, so a signed-out visitor's
 * row also appears only once the session lookup has settled; while it is
 * loading or errored nothing renders. The query key carries the user id so two
 * accounts in one browser never share a cached list.
 */
function RecentlyViewed() {
  const t = useTranslations("common.home");
  const isHydrated = useIsHydrated();
  const { user, isLoading, error } = useCurrentUser();
  const [localItems] = useState<RecentItem[]>(() => readRecent());
  const { data } = useQuery({
    queryKey: [...RECENT_VIEWS_QUERY_KEY, user?.id],
    queryFn: () => getRecentViews(),
    enabled: Boolean(user),
  });
  const items = user ? (data ?? []) : localItems;

  if (!isHydrated || isLoading || error || items.length === 0) return null;

  return (
    <div className="flex gap-4 flex-col">
      <div className="flex justify-between items-center">
        <Heading as="h2">{t("recentlyViewed")}</Heading>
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
