import React from "react";
import { FaStar } from "react-icons/fa6";

function RatingBadge({ rating }: { rating: number | null }) {
  if (rating === null) return null;

  return (
    <span className="flex items-center gap-1 text-xs text-white/60">
      <FaStar className="text-yellow-500" size="14" />
      {rating.toFixed(1)}
    </span>
  );
}

export default RatingBadge;
