import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Personalised or session-bound routes: nothing here is useful in an
      // index. /favorites, /watchlist, /lists, /stats, /upcoming, /following, /notes, /import, /pick and /history are per-user
      // views, so keep crawlers out of them.
      disallow: ["/api/", "/auth", "/profiles", "/favorites", "/watchlist", "/lists", "/stats", "/upcoming", "/following", "/notes", "/import", "/pick", "/history"],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
