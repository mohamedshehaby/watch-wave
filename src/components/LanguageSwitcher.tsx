"use client";
import React from "react";
import { useLocale } from "next-intl";
import { localizeHref } from "@/i18n/href";
import { usePathname } from "@/i18n/navigation";
import { ARABIC_RELEASED } from "@/i18n/release";
import { cn } from "@/lib/utils";

/** Each language is named in itself, so the link is readable by the people it is for. */
const OTHER = {
  en: { locale: "ar", name: "العربية" },
  ar: { locale: "en", name: "English" },
} as const;

/**
 * A link to the same page in the other language. A plain anchor on purpose: the switch is a full
 * page load, so `<html lang dir>`, the font, React Aria's locale and every cached TMDB response
 * change together. The server only knows the path, so the query string and fragment are added on click.
 * Renders nothing until Arabic is released (src/i18n/release.ts).
 */
function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const other = OTHER[locale];
  const href = localizeHref(pathname, other.locale);
  if (!ARABIC_RELEASED) return null;

  return (
    <a
      className={cn(
        "inline-flex shrink-0 items-center rounded-[8px] text-sm text-white/80 no-underline transition-opacity hover:opacity-80",
        className,
      )}
      data-language-switcher
      href={href}
      hrefLang={other.locale}
      lang={other.locale}
      onClick={(event) => {
        event.currentTarget.href = `${href}${window.location.search}${window.location.hash}`;
      }}
    >
      {other.name}
    </a>
  );
}

export default LanguageSwitcher;
