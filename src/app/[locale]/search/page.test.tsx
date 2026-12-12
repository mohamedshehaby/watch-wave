import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Canonicals and hreflang exist only once Arabic is released.
vi.mock("@/i18n/release", () => ({ ARABIC_RELEASED: true }));
vi.mock("@/features/search/SearchView", () => ({ default: () => null }));

import { generateMetadata } from "./page";

const meta = (q?: string | string[]) => generateMetadata({ searchParams: Promise.resolve({ q }) });

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example"));
afterEach(() => vi.unstubAllEnvs());

describe("/search metadata", () => {
  it.each([[undefined], [""], ["  "], ["star wars"], [["dune", "alien"]]])(
    "names the bare search page canonical for q=%j, so results are not indexed per query",
    async (q) => {
      const { alternates } = await meta(q);
      expect(alternates?.canonical).toBe("https://watch.example/search");
      expect(alternates?.languages).toMatchObject({ ar: "https://watch.example/ar/search" });
    },
  );

  it("still titles a results page by its query", async () => {
    expect((await meta("star wars")).title).toBe("Search results for “star wars” | Watch Wave");
  });
});
