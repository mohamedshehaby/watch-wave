import { beforeEach, describe, expect, it, vi } from "vitest";
import robots, { BLOCKED_AGENTS, PRIVATE, QUERY_VARIANTS } from "@/app/robots";
import { SHARE_IMAGE_PATH } from "@/lib/metadata";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
});

// English first, exactly as before; then the same pages under /ar.
const EXPECTED = [
  "/api/", "/tuner", ...PRIVATE, ...PRIVATE.map((path) => `/ar${path}`),
  ...QUERY_VARIANTS, ...QUERY_VARIANTS.map((path) => `/ar${path}`),
];

type Group = { userAgent: string | string[]; allow?: string; disallow: string | string[] };
const groups = () => robots().rules as Group[];
const everyone = () => groups()[0] as Group & { disallow: string[] };

/** robots.txt matching as Google documents it: a prefix of path + query, `*` any run of characters. */
const blocks = (rule: string, url: string) =>
  new RegExp("^" + rule.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")).test(url);
const blocked = (url: string) => everyone().disallow.some((rule) => blocks(rule, url));

describe("robots", () => {
  it("still names the routes it always did", () => {
    for (const path of ["/auth", "/profiles", "/favorites", "/watchlist", "/lists", "/stats"]) expect(PRIVATE).toContain(path);
  });

  it("allows everything except the private and API routes", () => {
    expect(everyone()).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: EXPECTED,
    });
  });

  it("keeps crawlers off the email's unsubscribe link in both languages", () => {
    expect(blocked("/unsubscribe?u=cku1p2x3y0000abcd1234efgh&s=sig")).toBe(true);
    expect(blocked("/ar/unsubscribe?u=cku1p2x3y0000abcd1234efgh&s=sig")).toBe(true);
  });

  it("disallows /watchlist alongside /favorites", () => {
    expect(everyone()).toMatchObject({ disallow: EXPECTED });
  });

  it("keeps /lists out but lets crawlers fetch shared links (/l/), which noindex keeps out of search", () => {
    const { disallow } = everyone();
    expect(disallow).toContain("/lists");
    expect(disallow).toContain("/ar/lists");
    expect(disallow.filter((rule) => "/ar/l/AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB".startsWith(rule))).toEqual([]);
    // robots.txt rules are prefixes: none may match a shared link, or chat apps get no link preview.
    expect(disallow.filter((rule) => "/l/AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB?page=2".startsWith(rule))).toEqual([]);
  });

  it("keeps crawlers off the query variants of the listings, in both languages", () => {
    for (const url of [
      "/movies?list=popular&page=2", "/series?page=3&list=top_rated", "/movies/genre/28?sort=rating",
      "/series/genre/18?page=2&year=2020&rating=7&lang=ko&status=0&services=mine", "/keywords/9715?type=tv",
      "/keywords/9715?page=2", "/networks/213?page=4", "/people?page=2", "/trending?page=2",
      "/trending?type=tv&window=week&page=3", "/search?q=matrix",
    ]) {
      expect(blocked(url), url).toBe(true);
      expect(blocked(`/ar${url}`), `/ar${url}`).toBe(true);
    }
  });

  it("leaves every canonical page, and the shared and profile links, crawlable", () => {
    for (const url of [
      "/", "/movies?list=popular", "/series?list=top_rated", "/movies/13", "/series/1399",
      "/series/1399/season/1", "/series/1399/season/1/episode/1", "/movies/genre/28", "/series/genre/18",
      "/keywords/9715", "/networks/213", "/people", "/people/287", "/trending", "/search",
      "/trending?type=tv&window=week", "/trending?window=week",
      "/l/AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB?page=2", "/u/AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB",
    ]) {
      expect(blocked(url), url).toBe(false);
      if (url !== "/") expect(blocked(`/ar${url}`), `/ar${url}`).toBe(false);
    }
    expect(blocked("/ar")).toBe(false);
  });

  it("lets link previews fetch the home page's share image", () => {
    expect(blocked(SHARE_IMAGE_PATH)).toBe(false);
  });

  it("turns away the AI and SEO crawlers, and only those", () => {
    expect(groups()).toHaveLength(2);
    const [, turnedAway] = groups();
    expect(turnedAway).toEqual({ userAgent: BLOCKED_AGENTS, disallow: "/" });
    for (const agent of ["meta-externalagent", "Amazonbot", "SemrushBot", "GPTBot", "ClaudeBot"]) {
      expect(BLOCKED_AGENTS).toContain(agent);
    }
    // A crawler named in a group of its own stops reading `*`: search engines and link previews must have none.
    const named = groups().flatMap((group) => group.userAgent).map((agent) => agent.toLowerCase());
    for (const agent of [
      "Googlebot", "Bingbot", "facebookexternalhit", "Twitterbot", "Slackbot", "WhatsApp", "TelegramBot", "Discordbot",
    ]) {
      expect(named).not.toContain(agent.toLowerCase());
    }
  });

  it("points at the sitemap on the configured origin", () => {
    expect(robots().sitemap).toBe("https://watch-wave.example/sitemap.xml");
  });

  it("falls back to localhost when NEXT_PUBLIC_SITE_URL is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(robots().sitemap).toBe("http://localhost:3000/sitemap.xml");
  });
});
