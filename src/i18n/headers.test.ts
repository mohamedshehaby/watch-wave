// @ts-expect-error -- Next ships this compiled copy without types; it is what Next itself matches headers with.
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config.js";

type Rule = { source: string; headers: { key: string; value: string }[] };

/** What Next sends for a URL: every matching rule in order, a later rule replacing an earlier one's key. */
async function headersFor(path: string) {
  const rules = (await nextConfig.headers?.()) as Rule[];
  const sent: Record<string, string> = {};
  for (const rule of rules) {
    if (!pathToRegexp(rule.source).test(path)) continue;
    for (const { key, value } of rule.headers) sent[key] = value;
  }
  return sent;
}

describe("security headers", () => {
  it("covers pages in both languages, API routes, static files and Tuner", async () => {
    for (const path of ["/", "/movies/13", "/ar", "/ar/profiles", "/api/health", "/api/export", "/tuner", "/tuner/", "/tuner/assets/index.js", "/calendar"]) {
      const sent = await headersFor(path);
      expect(sent["Content-Security-Policy"], path).toBe("frame-ancestors 'none'");
      expect(sent["X-Frame-Options"], path).toBe("DENY");
      expect(sent["X-Content-Type-Options"], path).toBe("nosniff");
      expect(sent["Referrer-Policy"], path).toBe("strict-origin-when-cross-origin");
      expect(sent["Strict-Transport-Security"], path).toMatch(/^max-age=\d{8,}/);
      expect(sent["Permissions-Policy"], path).toContain("camera=()");
    }
  });

  it("never restricts scripts or what the YouTube embed and Tuner are allowed", async () => {
    const sent = await headersFor("/movies/13");
    // A script policy needs a nonce per request: no cached pages, and a proxy this app does not have.
    expect(sent["Content-Security-Policy"]).not.toMatch(/script-src|default-src|form-action/);
    expect(sent["Permissions-Policy"]).not.toMatch(/autoplay|fullscreen|picture-in-picture|encrypted-media/);
  });

  it("keeps no-referrer on the token pages", async () => {
    for (const path of ["/auth/verify", "/ar/auth/verify", "/l/abc", "/ar/l/abc", "/u/abc", "/ar/u/abc"]) {
      const sent = await headersFor(path);
      expect(sent["Referrer-Policy"], path).toBe("no-referrer");
      expect(sent["X-Frame-Options"], path).toBe("DENY");
    }
    expect((await headersFor("/ar/u/abc"))["X-Robots-Tag"]).toBe("noindex, nofollow");
  });

  it("keeps the unsubscribe link out of indexes and away from other sites, without breaking its form", async () => {
    for (const path of ["/auth/reset", "/ar/auth/reset"]) {
      expect((await headersFor(path))["Referrer-Policy"], path).toBe("same-origin");
    }
    for (const path of ["/unsubscribe", "/ar/unsubscribe"]) {
      const sent = await headersFor(path);
      // Not no-referrer: a plain form post from a no-referrer page carries `Origin: null`, which Next's
      // server actions refuse (500), so the button would only work once the page's script had loaded.
      expect(sent["Referrer-Policy"], path).toBe("same-origin");
      expect(sent["X-Robots-Tag"], path).toBe("noindex, nofollow");
      expect(sent["X-Frame-Options"], path).toBe("DENY");
    }
  });

  it("leaves the calendar feed's and the relay's own Referrer-Policy, nosniff and CSP to their handlers", async () => {
    for (const path of ["/cal/abc", "/api/tuner/proxy"]) {
      const sent = await headersFor(path);
      expect(Object.keys(sent).sort(), path).toEqual(["Permissions-Policy", "Strict-Transport-Security", "X-Frame-Options"]);
    }
    expect((await headersFor("/api/tuner/session"))["X-Content-Type-Options"]).toBe("nosniff");
  });
});
