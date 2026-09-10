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
