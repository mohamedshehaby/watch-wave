import { describe, expect, it } from "vitest";
import nextConfig from "../../../../next.config.js";

describe("next.config headers", () => {
  it("sends Referrer-Policy: no-referrer on the token-bearing auth pages", async () => {
    const rules = await nextConfig.headers!();
    for (const source of ["/auth/reset", "/auth/verify"]) {
      const rule = rules.find((r: { source: string }) => r.source === source);
      expect(rule?.headers).toContainEqual({ key: "Referrer-Policy", value: "no-referrer" });
    }
  });

  it("sends no referrer and noindex on shared-list links, whose token is in the path", async () => {
    const rules = await nextConfig.headers!();
    const rule = rules.find((r: { source: string }) => r.source === "/l/:token");
    expect(rule?.headers).toContainEqual({ key: "Referrer-Policy", value: "no-referrer" });
    expect(rule?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow" });
  });
});
