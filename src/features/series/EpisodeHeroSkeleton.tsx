"use client";
import React from "react";
import { Skeleton } from "@heroui/react";

function EpisodeHeroSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="aspect-video w-full rounded-[14px] bg-[#52525b]" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-4 w-40 rounded-lg bg-[#3f3f46]" />
        <Skeleton className="h-8 w-72 rounded-lg bg-[#3f3f46]" />
        <Skeleton className="h-4 w-56 rounded-lg bg-[#3f3f46]" />
      </div>
    </div>
  );
}

export default EpisodeHeroSkeleton;
