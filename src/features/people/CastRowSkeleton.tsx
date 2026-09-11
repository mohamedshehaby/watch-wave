"use client";
import React from "react";
import { Skeleton } from "@heroui/react";

function CastRowSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-24 rounded-lg bg-[#3f3f46]" />
      <div className="flex gap-4 overflow-hidden">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="flex w-[140px] shrink-0 flex-col gap-2">
            <Skeleton className="aspect-[2/3] w-full rounded-[14px] bg-[#52525b]" />
            <Skeleton className="h-3 w-4/5 rounded-lg bg-[#3f3f46]" />
            <Skeleton className="h-3 w-3/5 rounded-lg bg-[#3f3f46]" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default CastRowSkeleton;
