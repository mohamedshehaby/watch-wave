import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/**
 * Locale-aware navigation. Import `Link`, `useRouter` and `usePathname` from here, never from
 * `next/link` or `next/navigation` (ESLint enforces it): hrefs stay the unprefixed ones `paths.*`
 * builds, and these add `/ar` when the visitor is on the Arabic site.
 *
 * A `Link` into a cached (ISR) page (movie, series, season, episode, person) passes `prefetch={false}`:
 * Next prefetches a static target in full, so every such link in view would build its whole page.
 */
export const { Link, useRouter, usePathname, getPathname } = createNavigation(routing);
