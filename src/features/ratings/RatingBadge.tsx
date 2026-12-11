import { FaStar } from "react-icons/fa6";
import { useTranslations } from "next-intl";

export default function RatingBadge({ value }: { value: number | null }) {
  const t = useTranslations("common.card");
  if (value === null) return null;
  return (
    <span
      role="img"
      aria-label={t("yourRating", { value })}
      className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-xs font-semibold text-white"
    >
      <FaStar aria-hidden className="text-accent" />
      {value}
    </span>
  );
}
