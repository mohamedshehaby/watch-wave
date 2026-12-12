import { beforeEach, describe, expect, it, vi } from "vitest";
import robots, { PRIVATE } from "@/app/robots";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
});

// English first, exactly as before; then the same pages under /ar.
const EXPECTED = ["/api/", "/tuner", ...PRIVATE, ...PRIVATE.map((path) => `/ar${path}`)];

describe("robots", () => {
  it("still names the routes it always did", () => {
    for (const path of ["/auth", "/profiles", "/favorites", "/watchlist", "/lists", "/stats"]) expect(PRIVATE).toContain(path);
  });

  it("allows everything except the private and API routes", () => {
    const rule = robots().rules;
    expect(rule).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: EXPECTED,
    });
  });

  it("disallows /watchlist alongside /favorites", () => {
    expect(robots().rules).toMatchObject({ disallow: EXPECTED });
  });

  it("keeps /lists out but lets crawlers fetch shared links (/l/), which noindex keeps out of search", () => {
    const { disallow } = robots().rules as { disallow: string[] };
    expect(disallow).toContain("/lists");
    expect(disallow).toContain("/ar/lists");
    expect(disallow.filter((rule) => "/ar/l/AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB".startsWith(rule))).toEqual([]);
    // robots.txt rules are prefixes: none may match a shared link, or chat apps get no link preview.
    expect(disallow.filter((rule) => "/l/AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB?page=2".startsWith(rule))).toEqual([]);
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
