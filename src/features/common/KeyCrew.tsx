import React from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { CREW_GROUPS } from "@/lib/types";
import type { CrewMember } from "@/lib/types";

/**
 * "Directed by …", "Written by …", "Created by …" under the facts block.
 * An optional section: it renders nothing rather than an empty heading when
 * the crew list is empty or holds no job CREW_GROUPS knows about.
 */
// CREW_GROUPS' labels are English display keys (the follow feed ranks by TMDB job, not by them); this maps each to its message.
const LABEL_KEYS = { "Directed by": "directedBy", "Written by": "writtenBy", "Created by": "createdBy" } as const;

function KeyCrew({ crew }: { crew: CrewMember[] }) {
  const t = useTranslations("details.crew");
  const groups = CREW_GROUPS.map((group) => ({
    label: group.label,
    members: crew.filter((member) => group.jobs.includes(member.job)),
  })).filter((group) => group.members.length > 0);

  if (groups.length === 0) return null;

  return (
    <section className="flex flex-col gap-1">
      {groups.map((group) => (
        <div
          key={group.label}
          className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm"
        >
          <span className="text-ink-a50">
            {group.label in LABEL_KEYS ? t(LABEL_KEYS[group.label as keyof typeof LABEL_KEYS]) : group.label}
          </span>
          {group.members.map((member, index) => (
            <span key={`${member.id}-${member.job}`} className="text-ink/80">
              <Link prefetch={false}
                href={paths.person(member.id)}
                className="underline-offset-4 transition-colors hover:text-ink hover:underline"
              >
                {member.name}
              </Link>
              {index < group.members.length - 1 && t("separator")}
            </span>
          ))}
        </div>
      ))}
    </section>
  );
}

export default KeyCrew;
