import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Canonicals and hreflang exist only once Arabic is released.
vi.mock("@/i18n/release", () => ({ ARABIC_RELEASED: true }));
vi.mock("@/features/media/KeywordView", () => ({ default: () => null }));
vi.mock("@/lib/tmdb/keywords", () => ({ getKeyword: vi.fn(async () => ({ id: 9715, name: "superhero" })) }));

import { generateMetadata } from "./page";

const meta = (search: { type?: string; page?: string }) =>
  generateMetadata({ params: Promise.resolve({ id: "9715" }), searchParams: Promise.resolve(search) });

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example"));
afterEach(() => vi.unstubAllEnvs());

describe("/keywords/[id] metadata", () => {
  it.each([
    [{}, "/keywords/9715"],
    [{ type: "movie" }, "/keywords/9715"],
    [{ type: "bogus", page: "2" }, "/keywords/9715"],
    [{ type: "tv" }, "/keywords/9715?type=tv"],
    [{ type: "tv", page: "4" }, "/keywords/9715?type=tv"],
  ])("makes %j canonical as %s, never with the page", async (search, path) => {
    const { alternates } = await meta(search);
    expect(alternates?.canonical).toBe(`https://watch.example${path}`);
    expect(alternates?.languages).toMatchObject({ ar: `https://watch.example/ar${path}` });
  });
});
