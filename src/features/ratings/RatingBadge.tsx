import { FaStar } from "react-icons/fa6";

export default function RatingBadge({ value }: { value: number | null }) {
  if (value === null) return null;
  return (
    <span
      role="img"
      aria-label={`Your rating: ${value} out of 10`}
      className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-xs font-semibold text-white"
    >
      <FaStar aria-hidden className="text-accent" />
      {value}
    </span>
  );
}
