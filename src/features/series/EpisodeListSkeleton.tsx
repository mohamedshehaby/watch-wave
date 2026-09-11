"use client";
import React from "react";
import { Skeleton } from "@heroui/react";

function EpisodeListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-28 rounded-lg bg-[#3f3f46]" />
      <div className="flex flex-col gap-4">
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-4 rounded-[14px] bg-[#27272a]/40 p-3 sm:flex-row"
          >
            <Skeleton className="aspect-video w-full shrink-0 rounded-[10px] bg-[#52525b] sm:w-[220px]" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-3/5 rounded-lg bg-[#3f3f46]" />
              <Skeleton className="h-3 w-2/5 rounded-lg bg-[#3f3f46]" />
              <Skeleton className="h-3 w-full rounded-lg bg-[#3f3f46]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default EpisodeListSkeleton;
