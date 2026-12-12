import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Canonicals and hreflang exist only once Arabic is released.
vi.mock("@/i18n/release", () => ({ ARABIC_RELEASED: true }));
vi.mock("@/features/media/TrendingView", () => ({ default: () => null }));

import { generateMetadata } from "./page";

const meta = (search: { type?: string; window?: string; page?: string }) =>
  generateMetadata({ searchParams: Promise.resolve(search) });

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example"));
afterEach(() => vi.unstubAllEnvs());

describe("/trending metadata", () => {
  it.each([
    [{}, "/trending"],
    [{ type: "movie", window: "day" }, "/trending"],
    [{ type: "bogus", window: "bogus" }, "/trending"],
    [{ page: "3" }, "/trending"],
    [{ type: "person", window: "week", page: "2" }, "/trending?type=person&window=week"],
    [{ type: "tv" }, "/trending?type=tv"],
    [{ type: "movie", window: "week" }, "/trending?window=week"],
  ])("makes %j canonical as %s, never with a default or the page", async (search, path) => {
    const { alternates } = await meta(search);
    expect(alternates?.canonical).toBe(`https://watch.example${path}`);
    expect(alternates?.languages).toMatchObject({ ar: `https://watch.example/ar${path}` });
  });
});
