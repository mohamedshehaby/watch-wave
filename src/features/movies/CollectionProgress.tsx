"use client";

import { useSeenKeys } from "@/features/library/useSeenKeys";
import { seenKey, watchedCount } from "@/lib/seenKeys";

export const collectionProgressText = (watched: number, total: number) => `You have watched ${watched} of ${total}.`;

/** Signed-in only, from the same keys the cards' marks read (no request of its own). */
export default function CollectionProgress({ ids }: { ids: number[] }) {
  const seen = useSeenKeys();
  if (!seen) return null;
  const watched = watchedCount(seen, ids.map((id) => seenKey("movie", id)));
  return (
    <p data-collection-progress className="text-sm text-white/60">
      {collectionProgressText(watched, ids.length)}
    </p>
  );
}
