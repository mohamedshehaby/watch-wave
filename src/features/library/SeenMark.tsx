import { FaBookmark, FaCircleCheck } from "react-icons/fa6";
import { useTranslations } from "next-intl";
import type { WatchStateValue } from "@/lib/types";

/** The small corner mark on a browse card; `id` lets the card's link take it into its accessible name. */
export default function SeenMark({ status, id }: { status: WatchStateValue; id: string }) {
  const t = useTranslations("common.card");
  const Icon = status === "watched" ? FaCircleCheck : FaBookmark;
  return (
    <span
      id={id}
      role="img"
      aria-label={t(status)}
      data-seen-mark={status}
      className="flex size-7 items-center justify-center rounded-full bg-black/70 text-sm text-white"
    >
      <Icon aria-hidden />
    </span>
  );
}
