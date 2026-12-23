import React from "react";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { profileUrl } from "@/lib/tmdb/images";
import { initials } from "@/lib/utils";
import type { PersonSummary } from "@/lib/types";

function PersonCard({ person }: { person: PersonSummary }) {
  const t = useTranslations("common");
  const src = profileUrl(person.profilePath, "h632");
  const knownFor = person.knownFor.join(t("listSeparator"));

  return (
    // Not prefetched, like MediaCard's link: the grid would build 20 person pages.
    <Link href={paths.person(person.id)} prefetch={false} className="block text-foreground">
      <Card className="group h-[300px] cursor-pointer gap-0 overflow-hidden rounded-[14px] p-0 shadow-nextui-md">
        <div className="relative h-full w-full bg-[#27272a]">
          {src ? (
            <Image
              fill
              alt={person.name}
              className="z-0 h-full w-full object-cover object-top brightness-50 transition group-hover:scale-110 group-hover:brightness-90"
              src={src}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-5xl font-semibold text-white/30">
              {initials(person.name)}
            </span>
          )}
        </div>

        <Card.Footer className="absolute bottom-0 z-10 h-auto w-full overflow-hidden rounded-b-[14px] border-[#27272a] bg-black/40 p-3 subpixel-antialiased backdrop-blur-sm backdrop-saturate-150">
          <div className="flex w-full flex-col">
            <h4 dir="auto" className="inline-block truncate text-lg font-medium text-white/90">
              {person.name}
            </h4>
            {knownFor && <p dir="auto" className="truncate text-xs text-white/60">{knownFor}</p>}
          </div>
        </Card.Footer>
      </Card>
    </Link>
  );
}

export default PersonCard;
