import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/**
 * Locale-aware navigation. Import `Link`, `useRouter` and `usePathname` from here, never from
 * `next/link` or `next/navigation` (ESLint enforces it): hrefs stay the unprefixed ones `paths.*`
 * builds, and these add `/ar` when the visitor is on the Arabic site.
 */
export const { Link, useRouter, usePathname, getPathname } = createNavigation(routing);
