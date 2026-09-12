"use client";
import React, { useEffect, useRef } from "react";
import { recordRecent } from "@/lib/recent";
import type { MediaSummary } from "@/lib/types";

/**
 * Mounted as the first child of each detail view. Renders nothing; its only
 * job is the localStorage write, which has to happen on the client.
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

  const key = `${media.mediaType}:${media.id}`;

  useEffect(() => {
    recordRecent(latest.current);
  }, [key]);

  return null;
}

export default RecordRecentlyViewed;
