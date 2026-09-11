"use client";
import React from "react";
import { Skeleton } from "@heroui/react";

function SeasonHeroSkeleton() {
  return (
    <div className="flex flex-col gap-8 md:flex-row">
      <Skeleton className="aspect-[2/3] w-[200px] rounded-[14px] bg-[#52525b] md:w-[280px]" />
      <div className="flex min-w-0 flex-col gap-5">
        <Skeleton className="h-8 w-64 rounded-lg bg-[#3f3f46]" />
        <Skeleton className="h-4 w-48 rounded-lg bg-[#3f3f46]" />
        <Skeleton className="h-4 w-80 rounded-lg bg-[#3f3f46]" />
      </div>
    </div>
  );
}

export default SeasonHeroSkeleton;
