import { describe, expect, it } from "vitest";
import nextConfig from "../../../../next.config.js";

describe("next.config headers", () => {
  it("keeps the token-bearing auth pages' URLs away from other sites", async () => {
    const rules = await nextConfig.headers!();
    // The reset page posts a form: no-referrer would make that post carry `Origin: null` (500 without JavaScript).
    for (const [source, value] of [
      ["/auth/reset", "same-origin"],
      ["/ar/auth/reset", "same-origin"],
      ["/auth/verify", "no-referrer"],
      ["/ar/auth/verify", "no-referrer"],
    ]) {
      const rule = rules.find((r: { source: string }) => r.source === source);
      expect(rule?.headers, source).toContainEqual({ key: "Referrer-Policy", value });
    }
  });

  it("sends no referrer and noindex on shared-list links, whose token is in the path", async () => {
    const rules = await nextConfig.headers!();
    const rule = rules.find((r: { source: string }) => r.source === "/l/:token");
    expect(rule?.headers).toContainEqual({ key: "Referrer-Policy", value: "no-referrer" });
    expect(rule?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow" });
  });
});
