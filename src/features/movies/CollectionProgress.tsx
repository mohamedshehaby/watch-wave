"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useSeenKeys } from "@/features/library/useSeenKeys";
import { seenKey, watchedCount } from "@/lib/seenKeys";

/** @deprecated English only and unused: the component reads `details.client.collection.progress`. */
export const collectionProgressText = (watched: number, total: number) => `You have watched ${watched} of ${total}.`;

/** Signed-in only, from the same keys the cards' marks read (no request of its own); hidden at 0 watched. */
export default function CollectionProgress({ ids }: { ids: number[] }) {
  const t = useTranslations("details.client.collection");
  const seen = useSeenKeys();
  // `ids` comes from a Server Component, so its reference is stable across this component's re-renders.
  const watched = useMemo(() => (seen ? watchedCount(seen, ids.map((id) => seenKey("movie", id))) : 0), [seen, ids]);
  if (watched === 0) return null;
  return (
    <p data-collection-progress className="text-sm text-white/60">
      {t("progress", { watched, total: ids.length })}
    </p>
  );
}
