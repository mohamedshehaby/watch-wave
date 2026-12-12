import type { MetadataRoute } from "next";
import { localizeHref } from "@/i18n/href";
import { siteUrl } from "@/lib/metadata";

// Personalised or session-bound routes: nothing here is useful in an index. Each is also
// disallowed under /ar. /l/ (shared lists) is deliberately absent in both languages. /tuner (signed-in
// only, outside the locale segment) is listed once, beside /api/.
export const PRIVATE = ["/auth", "/profiles", "/favorites", "/watchlist", "/lists", "/stats", "/upcoming", "/following", "/notes", "/import", "/pick", "/history", "/welcome"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/tuner", ...PRIVATE, ...PRIVATE.map((path) => localizeHref(path, "ar"))],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
