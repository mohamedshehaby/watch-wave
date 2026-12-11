import { FaBookmark, FaCircleCheck } from "react-icons/fa6";
import type { WatchStateValue } from "@/lib/types";

export const SEEN_LABELS = { watched: "Watched", watchlist: "On your watchlist" } as const satisfies Record<
  WatchStateValue,
  string
>;

/** The small corner mark on a browse card; `id` lets the card's link take it into its accessible name. */
export default function SeenMark({ status, id }: { status: WatchStateValue; id: string }) {
  const Icon = status === "watched" ? FaCircleCheck : FaBookmark;
  return (
    <span
      id={id}
      role="img"
      aria-label={SEEN_LABELS[status]}
      data-seen-mark={status}
      className="flex size-7 items-center justify-center rounded-full bg-black/70 text-sm text-white"
    >
      <Icon aria-hidden />
    </span>
  );
}
