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
