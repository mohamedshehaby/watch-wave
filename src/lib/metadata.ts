import type { Metadata } from "next";
import { ogLocale } from "@/i18n/format";
import { localizeHref } from "@/i18n/href";
import { ARABIC_RELEASED } from "@/i18n/release";
import { routing } from "@/i18n/routing";
import { backdropUrl } from "@/lib/tmdb/images";

export const SITE_NAME = "Watch Wave";

export const DEFAULT_DESCRIPTION =
  "A user-friendly platform where movie and TV show enthusiasts can easily access information about their favorite entertainment content.";

/**
 * Absolute origin for sitemap.xml and robots.txt, with no trailing slash so
 * callers can always concatenate a path that starts with "/".
 *
 * Resolved in order: `NEXT_PUBLIC_SITE_URL`, then Vercel's
 * `VERCEL_PROJECT_PRODUCTION_URL` (a bare host, so `https://` is prepended),
 * then `http://localhost:3000`.
 *
 * sitemap.ts and robots.ts are prerendered at build time, so this is
 * effectively a build-time value: changing it on Vercel needs a rebuild. The
 * Vercel fallback exists so a deployment with `NEXT_PUBLIC_SITE_URL` unset
 * does not bake localhost into the production sitemap and robots.txt.
 */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const base = explicit
    ? explicit
    : vercel
      ? `https://${vercel}`
      : "http://localhost:3000";
  return base.replace(/\/+$/, "");
}

export interface BuildMetadataInput {
  title: string;
  /** A TMDB overview. Blank or null falls back to DEFAULT_DESCRIPTION (on an Arabic page: to the layout's). */
  description?: string | null;
  /** A TMDB backdrop path such as "/abc.jpg", not a full URL. */
  image?: string | null;
  /**
   * The page's locale-free href from `paths.*`. With `locale`, adds the canonical URL and the
   * hreflang alternates (once Arabic is released). Only for indexable pages.
   */
  path?: string;
  /** The page's locale (`await getLocale()`). Every page passes it; `path` only the indexable ones. */
  locale?: string;
}

/**
 * Absolute URL of every language version of a `paths.*` href, plus `x-default` (English).
 * Undefined until Arabic is released (src/i18n/release.ts): no page may name an alternate before then.
 */
export function languageAlternates(path: string): Record<string, string> | undefined {
  if (!ARABIC_RELEASED) return undefined;
  const base = siteUrl();
  const urls = Object.fromEntries(
    routing.locales.map((locale) => [locale, `${base}${localizeHref(path, locale)}`]),
  );
  return { ...urls, "x-default": urls[routing.defaultLocale] };
}

/** `robots` for the root layout: until Arabic is released, `/ar` pages are served but not indexed. */
export function localeRobots(locale: string): Metadata["robots"] | undefined {
  return locale !== routing.defaultLocale && !ARABIC_RELEASED ? { index: false, follow: false } : undefined;
}

/**
 * The single source of page metadata. Every page's `generateMetadata` funnels
 * through this so the "<Name> | Watch Wave" title pattern, the description
 * fallback and the openGraph/twitter shape stay identical across the app.
 */
export function buildMetadata({ title, description, image, path, locale }: BuildMetadataInput): Metadata {
  const fullTitle = `${title} | ${SITE_NAME}`;
  const trimmed = description?.trim();
  // The fallback sentence is English. A page in another language leaves the description out instead,
  // so the layout's translated site description applies.
  const fallback = locale === undefined || locale === routing.defaultLocale ? DEFAULT_DESCRIPTION : undefined;
  const text = trimmed && trimmed.length > 0 ? trimmed : fallback;
  const imageUrl = backdropUrl(image ?? null, "w780");

  const languages = path !== undefined && locale !== undefined ? languageAlternates(path) : undefined;
  const localized = languages !== undefined;

  return {
    title: fullTitle,
    description: text,
    ...(languages && { alternates: { canonical: languages[locale!] ?? languages["x-default"], languages } }),
    openGraph: {
      ...(localized && {
        locale: ogLocale(locale!),
        alternateLocale: routing.locales.filter((other) => other !== locale).map(ogLocale),
      }),
      title: fullTitle,
      description: text,
      siteName: SITE_NAME,
      type: "website",
      images: imageUrl ? [{ url: imageUrl }] : undefined,
    },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title: fullTitle,
      description: text,
      images: imageUrl ? [imageUrl] : undefined,
    },
  };
}
