import { useLocale, useTranslations } from "next-intl";
import React from "react";
import Image from "next/image";
import Biography from "@/features/people/Biography";
import { profileUrl } from "@/lib/tmdb/images";
import { formatDate, initials } from "@/lib/utils";
import { departmentKey, type Person } from "@/lib/types";

function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex flex-col">
      <dt className="text-xs uppercase tracking-wide text-ink-a40">{label}</dt>
      <dd dir="auto" className="text-sm text-ink/80">{value}</dd>
    </div>
  );
}

function PersonHero({ person, links, action }: { person: Person; links?: React.ReactNode; action?: React.ReactNode }) {
  const src = profileUrl(person.profilePath, "h632");
  const locale = useLocale();
  const t = useTranslations("people.hero");
  const tDepartments = useTranslations("common.departments");
  // TMDB's department is English in every language; one it adds later is shown as sent.
  const department = departmentKey(person.knownForDepartment);

  return (
    <section className="flex flex-col gap-8 md:flex-row">
      <div className="relative aspect-[2/3] w-[200px] shrink-0 overflow-hidden rounded-[14px] bg-surface-secondary shadow-nextui-md md:w-[280px]">
        {src ? (
          <Image fill sizes="280px" priority alt={person.name} className="object-cover" src={src} />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-6xl font-semibold text-ink-a50">
            {initials(person.name)}
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        {/* The action (Follow, signed in only) sits right of the name and wraps under it when the name leaves
            no room. Rendering nothing leaves the <h1> alone in the row, laid out exactly as before. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <h1 dir="auto" className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{person.name}</h1>
          {action}
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Fact label={t("knownFor")} value={department ? tDepartments(department) : person.knownForDepartment} />
          <Fact label={t("born")} value={formatDate(person.birthday, locale)} />
          <Fact label={t("birthplace")} value={person.placeOfBirth} />
          <Fact label={t("died")} value={formatDate(person.deathday, locale)} />
        </dl>
        {links}
        <Biography text={person.biography} />
      </div>
    </section>
  );
}

export default PersonHero;
