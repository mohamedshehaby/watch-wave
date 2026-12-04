"use client";
import React from "react";
import { Skeleton } from "@heroui/react";

/** Fallbacks for the TMDB-backed sections, sized like what replaces them. */
export function TileSkeleton() {
  return (
    <div className="flex flex-col gap-1.5 rounded-[14px] bg-surface p-4">
      <Skeleton className="h-8 w-16 rounded-lg bg-[#3f3f46]" />
      <Skeleton className="h-4 w-24 rounded-lg bg-[#3f3f46]" />
    </div>
  );
}

export function GenresSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-40 rounded-lg bg-[#3f3f46]" />
      {["w-full", "w-4/5", "w-3/5", "w-2/5", "w-1/4"].map((width) => (
        <div key={width} className="grid grid-cols-[7rem_1fr] items-center gap-3">
          <Skeleton className="h-4 w-20 rounded-lg bg-[#3f3f46]" />
          <Skeleton className={`h-4 rounded-lg bg-[#52525b] ${width}`} />
        </div>
      ))}
    </div>
  );
}

export function PosterRowSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-48 rounded-lg bg-[#3f3f46]" />
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="flex flex-col gap-1">
            <Skeleton className="aspect-[2/3] w-full rounded-[10px] bg-[#52525b]" />
            <Skeleton className="h-4 w-4/5 rounded-lg bg-[#3f3f46]" />
          </div>
        ))}
      </div>
    </div>
  );
}
