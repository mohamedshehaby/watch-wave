import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { intlLocale } from "@/i18n/format";
import type { Locale } from "@/i18n/routing";

/**
 * Merge conditional class names and de-duplicate conflicting Tailwind
 * utilities. Replaces the `cn` helper that used to be re-exported by
 * `@nextui-org/react` (HeroUI v3 does not export one).
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * "1963-12-18" -> "December 18, 1963" ("18 ديسمبر 1963" in Arabic, Latin digits); null for empty or
 * unparsable input. `locale` is the page's: `useLocale()` in a component, `getLocale()` in an async one.
 */
export function formatDate(iso: string | null | undefined, locale: Locale): string | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  if (m > 12 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) return null;
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toLocaleDateString(intlLocale(locale), {
    year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
  });
}

/** Today's date as UTC `YYYY-MM-DD`, comparable with TMDB air dates (which carry no time or zone). */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

// Written out, not `Intl` unit formatting: a Client Component calls this too, and the server's and
// the browser's ICU abbreviate units differently (a React #418).
const RUNTIME_UNITS: Record<Locale, { hours: (n: number) => string; minutes: (n: number) => string }> = {
  en: { hours: (n) => `${n}h`, minutes: (n) => `${n}m` },
  ar: { hours: (n) => `${n} س`, minutes: (n) => `${n} د` },
};

/** 139 -> "2h 19m" ("2 س 19 د" in Arabic); 45 -> "45m"; 120 -> "2h"; null/undefined/<=0 -> null. */
export function formatRuntime(minutes: number | null | undefined, locale: Locale): string | null {
  if (!minutes || minutes <= 0) return null;
  const units = RUNTIME_UNITS[locale];
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return units.minutes(mins);
  if (mins === 0) return units.hours(hours);
  return `${units.hours(hours)} ${units.minutes(mins)}`;
}

/** First letter of the first two words, uppercased. */
export function initials(name: string): string {
  const result = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
  return result || "?";
}
