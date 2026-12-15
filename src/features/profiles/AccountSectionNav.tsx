"use client";
import React from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

// Each id is a section heading's; the key is its label under account.client.nav.
const SECTIONS = [
  { id: "profile", key: "profile" },
  { id: "where-to-watch", key: "whereToWatch" },
  { id: "preferences", key: "preferences" },
  { id: "public-profile", key: "publicProfile" },
  { id: "security", key: "security" },
  { id: "your-data", key: "data" },
  { id: "danger-zone", key: "danger" },
] as const;

/** The account page's section menu: a sticky column from `lg` up, a scrollable row of links below it. */
export default function AccountSectionNav() {
  const t = useTranslations("account.client.nav");
  const [active, setActive] = React.useState<string>(SECTIONS[0].id);

  React.useEffect(() => {
    // Without it (jsdom, very old browsers) the links still work; only the highlight stays on the first.
    if (typeof IntersectionObserver === "undefined") return;
    // A section is "in view" while it crosses a band just under the navbar; the first such one wins.
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = e.target.querySelector("h2")?.id;
          if (!id) continue;
          if (e.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        const first = SECTIONS.find((s) => visible.has(s.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-112px 0px -55% 0px" },
    );
    for (const s of SECTIONS) {
      const section = document.getElementById(s.id)?.closest("section");
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <nav aria-label={t("label")} className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0">
        {SECTIONS.map((s) => (
          <li key={s.id} className="shrink-0">
            {/* An in-page anchor, not a route: a plain <a> keeps the page and its scroll. */}
            <a
              aria-current={active === s.id ? "location" : undefined}
              className={cn(
                "flex min-h-10 items-center whitespace-nowrap rounded-lg px-3 text-sm transition-colors",
                "focus-visible:outline-2 focus-visible:outline-[var(--focus)]",
                active === s.id ? "bg-ink/10 font-medium text-ink" : "text-ink/70 hover:bg-ink/5 hover:text-ink",
              )}
              href={`#${s.id}`}
              onClick={() => setActive(s.id)}
            >
              {t(s.key)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
