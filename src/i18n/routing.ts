import { defineRouting } from "next-intl/routing";

/**
 * English keeps its URLs (`/movies/13`), Arabic lives under `/ar`. The locale comes from the URL
 * alone: no Accept-Language redirect and no cookie, so an English response never depends on the visitor.
 * There is no proxy; `next.config.js` rewrites unprefixed paths to the `[locale]` segment.
 */
export const routing = defineRouting({
  locales: ["en", "ar"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  localeDetection: false,
  localeCookie: false,
});

export type Locale = (typeof routing.locales)[number];

export const isRtl = (locale: string) => locale === "ar";
