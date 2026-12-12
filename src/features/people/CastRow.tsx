import React from "react";
import { useTranslations } from "next-intl";
import Heading from "@/components/Heading";
import CastCard from "@/features/people/CastCard";
import type { CastMember } from "@/lib/types";

function CastRow({ cast, title }: { cast: CastMember[]; title?: string }) {
  const t = useTranslations("people.cast");
  if (cast.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{title ?? t("title")}</Heading>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 scrollbar-none">
        {cast.map((member) => (
          <li key={`${member.id}-${member.order}`} className="shrink-0">
            <CastCard member={member} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default CastRow;
