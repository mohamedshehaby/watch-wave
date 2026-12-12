import React from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import type { Keyword, MediaType } from "@/lib/types";

/** Same pill styling as GenreChips, so the two chip rows on a detail page match. */
const CHIP_CLASSES =
  "rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/70 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white/90";

function KeywordChips({ keywords, mediaType }: { keywords: Keyword[]; mediaType: MediaType }) {
  const t = useTranslations("details.keywords");
  if (keywords.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{t("heading")}</Heading>
      <ul className="flex flex-wrap gap-2">
        {keywords.map((keyword) => (
          <li key={keyword.id}>
            <Link href={paths.keyword(keyword.id, { type: mediaType })} className={CHIP_CLASSES}>
              {keyword.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default KeywordChips;
