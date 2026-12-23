import React from "react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { profileUrl } from "@/lib/tmdb/images";
import { initials } from "@/lib/utils";
import type { CastMember } from "@/lib/types";

function CastCard({ member }: { member: CastMember }) {
  const src = profileUrl(member.profilePath, "w185");

  return (
    <Link
      href={paths.person(member.id)}
      // Not prefetched, like MediaCard's link: a cast row would build every person page in view.
      prefetch={false}
      className="group flex w-[140px] shrink-0 flex-col gap-2 text-foreground"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[14px] bg-surface-secondary shadow-nextui-md">
        {src ? (
          <Image
            fill
            sizes="140px"
            alt=""
            className="object-cover brightness-90 transition group-hover:scale-105 group-hover:brightness-100"
            src={src}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-3xl font-semibold text-ink-a50">
            {initials(member.name)}
          </span>
        )}
      </div>
      <div className="flex flex-col">
        <span dir="auto" className="truncate text-sm font-medium text-ink/90">{member.name}</span>
        {member.character && (
          <span dir="auto" className="truncate text-xs text-ink/60">{member.character}</span>
        )}
      </div>
    </Link>
  );
}

export default CastCard;
