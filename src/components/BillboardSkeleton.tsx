"use client";
import React from "react";
import { Skeleton } from "@heroui/react";

/**
 * Stand-in for the home page's <Slider>, which renders a Swiper of full-bleed
 * billboards at h-[80dvh]. Matching that height keeps the page from jumping
 * when the real slider streams in.
 */
function BillboardSkeleton() {
  return <Skeleton className="h-[80dvh] w-full rounded-none bg-surface-secondary" />;
}

export default BillboardSkeleton;
