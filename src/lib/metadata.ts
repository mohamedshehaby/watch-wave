import type { Metadata } from "next";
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
  /** A TMDB overview. Blank or null falls back to DEFAULT_DESCRIPTION. */
  description?: string | null;
  /** A TMDB backdrop path such as "/abc.jpg", not a full URL. */
  image?: string | null;
}

/**
 * The single source of page metadata. Every page's `generateMetadata` funnels
 * through this so the "<Name> | Watch Wave" title pattern, the description
 * fallback and the openGraph/twitter shape stay identical across the app.
 */
export function buildMetadata({ title, description, image }: BuildMetadataInput): Metadata {
  const fullTitle = `${title} | ${SITE_NAME}`;
  const trimmed = description?.trim();
  const text = trimmed && trimmed.length > 0 ? trimmed : DEFAULT_DESCRIPTION;
  const imageUrl = backdropUrl(image ?? null, "w780");

  return {
    title: fullTitle,
    description: text,
    openGraph: {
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
