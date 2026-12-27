import type { Metadata } from "next";
import { ogLocale } from "@/i18n/format";
import { localizeHref } from "@/i18n/href";
import { ARABIC_RELEASED } from "@/i18n/release";
import { routing } from "@/i18n/routing";
import { backdropUrl } from "@/lib/tmdb/images";

export const SITE_NAME = "Watch Wave";

/** Equal to `common.site.description` in messages/en (a test pins it). */
export const DEFAULT_DESCRIPTION =
  "Track the movies and series you watch: a watchlist, ratings, episode progress, where to stream each title and what airs next.";

/**
 * The site's own share image, for the home page: the wave mark over the name on the dark page colour, with
 * nothing to translate, so one file serves both languages. It is a file in public/ (its URL has a dot, so
 * the locale rewrite leaves it alone) and is never localized. `node scripts/visual/share-image.mjs` draws
 * it again; a unit test reads the file's real size against SHARE_IMAGE_SIZE.
 */
export const SHARE_IMAGE_PATH = "/share.png";
export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

/** The site's share image as `buildMetadata`'s `wideImage`. */
export const shareImage = () => ({ url: `${siteUrl()}${SHARE_IMAGE_PATH}`, ...SHARE_IMAGE_SIZE });

const DESCRIPTION_MAX = 160;

/**
 * A meta description: whitespace collapsed and, past `max` UTF-16 units, cut at the last space with an
 * ellipsis. Text with no usable space (one long token) is cut between graphemes, so a surrogate pair or
 * a letter and its combining marks are never split.
 */
export function metaDescription(text: string, max = DESCRIPTION_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const space = flat.lastIndexOf(" ", max - 1);
  let head = "";
  if (space >= max / 2) head = flat.slice(0, space);
  else {
    // Array.from, not for-of: the tsconfig target has no iteration of Intl's Segments.
    const graphemes = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(flat), (s) => s.segment);
    for (const segment of graphemes) {
      if (head.length + segment.length > max - 1) break;
      head += segment;
    }
  }
  return `${head.replace(/[\s.,;:!?،؛؟\-–—]+$/, "")}…`;
}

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
  /** The page's name, suffixed with the site's. Left out (the home page only): the bare site name. */
  title?: string;
  /**
   * A TMDB overview, cut to about 160 characters (`metaDescription`). Blank or null falls back to
   * DEFAULT_DESCRIPTION (on an Arabic page: to the layout's).
   */
  description?: string | null;
  /** A TMDB backdrop path such as "/abc.jpg", not a full URL. */
  image?: string | null;
  /**
   * An absolute URL of a wide image of our own, with its size in pixels (the home page: `shareImage()`),
   * used when there is no `image`. Shared like a backdrop, as a large card, plus `og:image:width`/`height`.
   */
  wideImage?: { url: string; width: number; height: number } | null;
  /**
   * An absolute URL of an image that is not wide (a person's portrait), used when there is neither an
   * `image` nor a `wideImage`. The twitter card stays `summary`: a large card would crop it.
   */
  squareImage?: string | null;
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
export function buildMetadata({
  title,
  description,
  image,
  wideImage,
  squareImage,
  path,
  locale,
}: BuildMetadataInput): Metadata {
  const fullTitle = title === undefined ? SITE_NAME : `${title} | ${SITE_NAME}`;
  const trimmed = description ? metaDescription(description) : "";
  // The fallback sentence is English. A page in another language leaves the description out instead,
  // so the layout's translated site description applies.
  const fallback = locale === undefined || locale === routing.defaultLocale ? DEFAULT_DESCRIPTION : undefined;
  const text = trimmed.length > 0 ? trimmed : fallback;
  const backdrop = backdropUrl(image ?? null, "w780");
  // A backdrop or our own wide image makes a large card; a portrait only a small one.
  const wide = backdrop ? { url: backdrop } : (wideImage ?? null);
  const shared = wide ?? (squareImage ? { url: squareImage } : null);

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
      images: shared ? [shared] : undefined,
    },
    twitter: {
      card: wide ? "summary_large_image" : "summary",
      title: fullTitle,
      description: text,
      images: shared ? [shared.url] : undefined,
    },
  };
}
