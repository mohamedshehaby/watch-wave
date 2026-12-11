import React from "react";
import MediaCard from "@/features/media/MediaCard";
import type { Rating } from "@prisma/client";
import { getDetailsSettled } from "@/lib/tmdb/details";
import RatingBadge from "./RatingBadge";

const EMPTY = <p className="text-white/60">You haven&apos;t rated anything yet.</p>;

export default async function RatedGrid({ rows }: { rows: Rating[] }) {
  if (rows.length === 0) return EMPTY;

  const items = (await getDetailsSettled(rows, "rating")).map(({ row, media }) => ({
    media,
    value: row.value,
  }));

  if (items.length === 0) return EMPTY;

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ media, value }) => (
        <div className="relative" key={`${media.mediaType}-${media.id}`}>
          <MediaCard media={media} seenMark={false} />
          <div className="pointer-events-none absolute left-2 top-2 z-20">
            <RatingBadge value={value} />
          </div>
        </div>
      ))}
    </div>
  );
}
