import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge conditional class names and de-duplicate conflicting Tailwind
 * utilities. Replaces the `cn` helper that used to be re-exported by
 * `@nextui-org/react` (HeroUI v3 does not export one).
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Turn a snake_case TMDB list kind (e.g. "top_rated") into a display title
 * ("Top rated") — only the first word is capitalized, matching the output
 * the old inline page logic produced.
 */
export function listTitle(kind: string): string {
  const words = kind.split("_").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "1963-12-18" -> "December 18, 1963"; null for empty or unparsable input. */
export function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  if (m > 12 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) return null;
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
  });
}

/** Today's date as UTC `YYYY-MM-DD`, comparable with TMDB air dates (which carry no time or zone). */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** 139 -> "2h 19m"; 45 -> "45m"; 120 -> "2h"; null/undefined/<=0 -> null. */
export function formatRuntime(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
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
