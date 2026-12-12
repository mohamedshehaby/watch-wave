import { useLocale, useTranslations } from "next-intl";
import React from "react";
import { Chip } from "@heroui/react";
import { formatDate } from "@/lib/utils";
import type { Certification } from "@/lib/types";

function CertificationBadge({ certification }: { certification: Certification }) {
  const { rating, releaseDate } = certification;
  const locale = useLocale();
  const t = useTranslations("details.certification");
  if (!rating) return null;

  // formatDate returns null for an empty or unparsable date, which collapses the
  // title back to the plain region sentence rather than "released null".
  const released = formatDate(releaseDate, locale);
  const title = released ? t("usReleased", { date: released }) : t("us");

  return (
    // HeroUI v3's Chip documents only children/className/color/variant/size, so the
    // tooltip text lives on a wrapping span rather than being passed to the Chip.
    <span title={title} aria-label={title} className="inline-flex">
      <Chip size="sm" variant="secondary">
        {rating}
      </Chip>
    </span>
  );
}

export default CertificationBadge;
