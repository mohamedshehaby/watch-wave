"use client";
import React from "react";
import { Card, Skeleton } from "@heroui/react";

function ListSkeleton({ itemsNumber = 4 }: { itemsNumber?: number }) {
  return (
    <div className="text-ink flex gap-8 flex-col text-md md:text-xl lg:text-2xl font-semibold">
      <div className="grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 ">
        {Array.from({ length: itemsNumber }).map((_, index) => (
          <Card key={index} className=" space-y-5 gap-0 rounded-[14px] p-4">
            {/* v3 Skeleton is a self-contained placeholder box, so the inner
                sizing divs the v2 API required are gone. */}
            <Skeleton className="h-24 rounded-lg bg-default-strong" />
            <div className="space-y-3">
              <Skeleton className="h-3 w-3/5 rounded-lg bg-default" />
              <Skeleton className="h-3 w-4/5 rounded-lg bg-default" />
              <Skeleton className="h-3 w-2/5 rounded-lg bg-default-strong" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default ListSkeleton;
