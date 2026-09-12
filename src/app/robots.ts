import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Personalised or session-bound routes: nothing here is useful in an
      // index and /favorites redirects to /auth for an anonymous crawler.
      disallow: ["/api/", "/auth", "/profiles", "/favorites"],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
