import type { Locale } from "./routing";

/**
 * The locale to hand to `Intl.*`. Arabic uses Latin digits (ratings, years and counts read the
 * same in both languages, and server and browser cannot disagree on the numbering system).
 */
export const intlLocale = (locale: string): string => (locale === "ar" ? "ar-u-nu-latn" : "en-US");

/** TMDB's `language` parameter. */
export const tmdbLanguage = (locale: Locale | string): string => (locale === "ar" ? "ar-SA" : "en-US");

/** OpenGraph's `og:locale`. */
export const ogLocale = (locale: string): string => (locale === "ar" ? "ar_AR" : "en_US");
