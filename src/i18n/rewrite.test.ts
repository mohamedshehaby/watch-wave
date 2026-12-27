// @ts-expect-error -- Next ships this compiled copy without types; it is what Next itself matches rewrites with.
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config.js";
import { SHARE_IMAGE_PATH } from "@/lib/metadata";

describe("the locale rewrite", () => {
  it("leaves Next's forwarded server action paths alone", async () => {
    const rules = (await nextConfig.rewrites?.()) as { beforeFiles: { source: string }[] };
    const source = pathToRegexp(rules.beforeFiles[1].source);
    expect(source.test("/movies/13")).toBe(true);
    expect(source.test("/ar/movies/13")).toBe(false);
    // Next forwards an action to `/[locale]/...`, the literal route pattern.
    expect(source.test("/[locale]")).toBe(false);
    expect(source.test("/[locale]/favorites")).toBe(false);
  });

  it("leaves the share image alone: a file in public/, one URL for both languages", async () => {
    const rules = (await nextConfig.rewrites?.()) as { beforeFiles: { source: string }[] };
    expect(pathToRegexp(rules.beforeFiles[1].source).test(SHARE_IMAGE_PATH)).toBe(false);
  });

  it("leaves Tuner alone and serves its document at /tuner and /tuner/", async () => {
    const rules = (await nextConfig.rewrites?.()) as { beforeFiles: { source: string; destination: string }[] };
    const locale = pathToRegexp(rules.beforeFiles[1].source);
    for (const path of ["/tuner", "/tuner/", "/tuner/anything"]) expect(locale.test(path)).toBe(false);
    expect(locale.test("/tuners")).toBe(true);
    const tuner = rules.beforeFiles.find((rule) => rule.destination === "/tuner/index.html")!;
    // Next matches a rewrite's source with or without a trailing slash.
    expect(pathToRegexp(tuner.source).test("/tuner")).toBe(true);
    expect(pathToRegexp(tuner.source, [], { strict: false }).test("/tuner/")).toBe(true);
    expect(pathToRegexp(tuner.source).test("/ar/tuner")).toBe(false);
  });

  it("still redirects a trailing slash away, except /tuner/ (its service worker's scope)", async () => {
    expect(nextConfig.skipTrailingSlashRedirect).toBe(true);
    const rule = (await nextConfig.redirects?.())!.find((redirect) => redirect.destination === "/:path")!;
    const source = pathToRegexp(rule.source, [], { strict: true });
    for (const path of ["/movies/", "/movies/13/", "/ar/", "/ar/tuner/", "/tuner/assets/", "/api/search/"]) expect(source.test(path)).toBe(true);
    for (const path of ["/tuner/", "/movies", "/", "//example.com/", "/\\example.com/"]) expect(source.test(path)).toBe(false);
  });
});
