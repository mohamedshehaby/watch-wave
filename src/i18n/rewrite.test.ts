// @ts-expect-error -- Next ships this compiled copy without types; it is what Next itself matches rewrites with.
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config.js";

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
});
