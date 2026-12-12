import type { MetadataRoute } from "next";
import { localizeHref } from "@/i18n/href";
import { siteUrl } from "@/lib/metadata";

// Personalised or session-bound routes: nothing here is useful in an index. Each is also
// disallowed under /ar. /l/ (shared lists) is deliberately absent in both languages.
export const PRIVATE = ["/auth", "/profiles", "/favorites", "/watchlist", "/lists", "/stats", "/upcoming", "/following", "/notes", "/import", "/pick", "/history", "/welcome"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...PRIVATE, ...PRIVATE.map((path) => localizeHref(path, "ar"))],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
