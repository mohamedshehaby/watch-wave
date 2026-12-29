import type { MetadataRoute } from "next";
import { localizeHref } from "@/i18n/href";
import { siteUrl } from "@/lib/metadata";

// Personalised or session-bound routes: nothing here is useful in an index. Each is also
// disallowed under /ar. /l/ (shared lists) is deliberately absent in both languages. /tuner (signed-in
// only, outside the locale segment) is listed once, beside /api/. /unsubscribe is the new-episode email's
// signed link: one visitor's page, with nothing to index.
export const PRIVATE = ["/auth", "/profiles", "/favorites", "/watchlist", "/lists", "/stats", "/upcoming", "/following", "/notes", "/import", "/pick", "/history", "/welcome", "/unsubscribe"];

/**
 * Query variants of the public listings: an unbounded space (page x sort x year x ...) whose pages all name
 * a shorter URL as canonical, and each one is a server render. A robots.txt rule is a prefix of path plus
 * query, with `*` as a wildcard, so each rule names its own route and none can match a shared list
 * (`/l/<token>?page=2`) or a detail page. `?list=` stays crawlable: it is the page (`/movies?list=popular`).
 * The price: `/keywords/<id>?type=tv` is a canonical page and is no longer crawled either (it doubles an
 * unbounded id space). `/trending?type=`/`?window=` are five canonical URLs and stay crawlable: only their
 * `page` param is blocked.
 */
export const QUERY_VARIANTS = [
  "/movies?*page=",
  "/series?*page=",
  "/movies/genre/*?",
  "/series/genre/*?",
  "/keywords/*?",
  "/networks/*?",
  "/people?",
  "/trending?*page=",
  "/search?",
];

/**
 * Crawlers that feed AI training or SEO tools, not a search engine or a link preview: together they walked
 * tens of thousands of pages a day and took the site past its transfer allowance. A crawler with a group of
 * its own ignores the `*` group, so only these get one; Googlebot, Bingbot and the preview fetchers
 * (facebookexternalhit, Twitterbot, Slackbot, WhatsApp, TelegramBot, Discordbot) stay under `*`.
 */
export const BLOCKED_AGENTS = [
  "meta-externalagent", "Amazonbot", "SemrushBot", "GPTBot", "ClaudeBot", "CCBot", "Bytespider", "AhrefsBot",
  "MJ12bot", "DotBot", "PetalBot",
];

export default function robots(): MetadataRoute.Robots {
  const everyLanguage = (rules: string[]) => [...rules, ...rules.map((path) => localizeHref(path, "ar"))];
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/tuner", ...everyLanguage(PRIVATE), ...everyLanguage(QUERY_VARIANTS)],
      },
      { userAgent: BLOCKED_AGENTS, disallow: "/" },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
