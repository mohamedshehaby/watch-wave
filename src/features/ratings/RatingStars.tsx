"use client";

import { FaRegStar, FaStar } from "react-icons/fa6";

const STARS = Array.from({ length: 10 }, (_, i) => i + 1);

export default function RatingStars({
  value,
  onSelect,
  isDisabled = false,
}: {
  value: number | null;
  onSelect: (value: number | null) => void;
  isDisabled?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div role="group" aria-label="Your rating" className="flex flex-nowrap">
        {STARS.map((n) => {
          const Icon = value !== null && n <= value ? FaStar : FaRegStar;
          return (
            <button
              key={n}
              type="button"
              aria-label={`Rate ${n} out of 10`}
              aria-pressed={n === value}
              disabled={isDisabled}
              onClick={() => onSelect(n)}
              className="flex size-7 items-center justify-center rounded-sm text-accent outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              <Icon aria-hidden className="size-5" />
            </button>
          );
        })}
      </div>
      {value !== null && (
        <button
          type="button"
          disabled={isDisabled}
          onClick={() => onSelect(null)}
          className="rounded-sm text-sm text-zinc-400 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        >
          Clear rating
        </button>
      )}
    </div>
  );
}
