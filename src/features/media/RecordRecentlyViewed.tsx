"use client";
import React, { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { recordRecentView } from "@/lib/actions/recentViews";
import { RECENT_VIEWS_QUERY_KEY, pickSummary, recordRecent } from "@/lib/recent";
import type { MediaSummary } from "@/lib/types";

/**
 * Mounted as the first child of each detail view. Renders nothing; its only
 * job is recording the visit, which has to happen on the client. Signed out,
 * it writes localStorage; signed in, it calls the `recordRecentView` server
 * action instead (never both, and local entries are never merged into the
 * account), then invalidates the list query so the home row is fresh. While
 * the session lookup is loading or has failed, neither store is written.
 * Accepted trade-off: recording therefore waits on the session round trip,
 * even for signed-out visitors.
 *
 * The effect keys off `mediaType:id` rather than the `media` object: props
 * from a Server Component are a fresh object on every server render, so an
 * object dependency would re-record on re-renders that are not actually a new
 * page view. A ref carries the current object into the effect so the
 * dependency stays a primitive without lying to the exhaustive-deps rule.
 * The ref itself is kept current from a deps-less effect rather than during
 * render, since mutating a ref's `.current` in the render body is disallowed
 * by `react-hooks/refs`.
 */
function RecordRecentlyViewed({ media }: { media: MediaSummary }) {
  const latest = useRef(media);

  useEffect(() => {
    latest.current = media;
  });

  const queryClient = useQueryClient();
  const { user, isLoading, error } = useCurrentUser();
  const hasError = Boolean(error);
  const userId = user?.id;

  const key = `${media.mediaType}:${media.id}`;

  useEffect(() => {
    if (isLoading || hasError) return;
    if (userId === undefined) {
      recordRecent(latest.current);
      return;
    }
    recordRecentView(pickSummary(latest.current))
      .then((res) => {
        if ("ok" in res) queryClient.invalidateQueries({ queryKey: RECENT_VIEWS_QUERY_KEY });
      })
      .catch(() => {});
  }, [key, isLoading, hasError, userId, queryClient]);

  return null;
}

export default RecordRecentlyViewed;
