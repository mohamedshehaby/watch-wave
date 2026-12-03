"use client";

import type { LibraryMedia } from "@/lib/types";
import StatusControls from "@/features/library/StatusControls";
import RatingControl from "@/features/ratings/RatingControl";

export default function HeroLibraryControls(props: LibraryMedia) {
  return (
    <div className="absolute right-4 top-[4.75rem] z-20 flex items-center gap-2 md:right-[8.5rem] md:top-8">
      <StatusControls {...props} />
      <RatingControl {...props} />
    </div>
  );
}
