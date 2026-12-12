import { routing, type Locale } from "./routing";

/** Paths that exist once, outside the locale segment. */
const UNLOCALIZED = /^\/(api|cal|tuner)(\/|$)/;

/**
 * Prefixes an internal href from `paths.*` for a locale: `/movies/13` -> `/ar/movies/13`.
 * English, external URLs, `#fragments` and the unlocalized routes come back unchanged.
 * For the places next-intl's `Link`/`useRouter` do not reach: server `redirect()`, HeroUI hrefs,
 * `window.location`, NextAuth callback URLs and email links.
 */
export function localizeHref(href: string, locale: string): string {
  if (locale === routing.defaultLocale || !href.startsWith("/") || UNLOCALIZED.test(href)) return href;
  if (href === `/${locale}` || href.startsWith(`/${locale}/`) || href.startsWith(`/${locale}?`)) return href;
  return href === "/" ? `/${locale}` : `/${locale}${href}`;
}

/** The inverse, for the language switcher: `/ar/movies/13` -> `/movies/13`. */
export function stripLocale(pathname: string): string {
  for (const locale of routing.locales) {
    if (pathname === `/${locale}`) return "/";
    if (pathname.startsWith(`/${locale}/`)) return pathname.slice(locale.length + 1);
  }
  return pathname;
}

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (routing.locales as readonly string[]).includes(value);

/**
 * The locale a server action or route handler was told about. They have no page, so the client
 * passes `useLocale()` as an argument (or `?locale=`); it is client input, so anything that is not
 * a supported locale becomes English.
 */
export const toLocale = (value: unknown): Locale => (isLocale(value) ? value : routing.defaultLocale);
