import { afterEach, describe, expect, it, vi } from "vitest";
import { locale } from "next/root-params";
import { getMovieVideos } from "@/lib/tmdb/movies";
import { getTvShowVideos } from "@/lib/tmdb/series";
import { getMovieReviews, getTvShowReviews } from "@/lib/tmdb/reviews";

// TMDB treats `language` as a filter, not a preference, on /videos and /reviews: with `ar-SA`
// alone an Arabic detail page loses its trailers and its reviews.
function mockFetch() {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ results: [] }) });
  vi.stubGlobal("fetch", fn);
  return fn;
}
const params = (fn: ReturnType<typeof vi.fn>, call: number) => new URL(fn.mock.calls[call][0] as string).searchParams;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(locale).mockResolvedValue("en");
});

describe("endpoints where language filters", () => {
  it("asks for Arabic, English and untagged videos on an Arabic page", async () => {
    vi.mocked(locale).mockResolvedValue("ar");
    const fn = mockFetch();
    await getMovieVideos(13);
    await getTvShowVideos(1399);
    for (const call of [0, 1]) {
      expect(params(fn, call).get("language")).toBe("ar-SA");
      expect(params(fn, call).get("include_video_language")).toBe("ar,en,null");
    }
  });

  it("leaves the English video request as it was", async () => {
    const fn = mockFetch();
    await getMovieVideos(13);
    await getTvShowVideos(1399);
    for (const call of [0, 1]) {
      expect(params(fn, call).get("language")).toBe("en-US");
      expect(params(fn, call).has("include_video_language")).toBe(false);
    }
  });

  it("always reads reviews in English, the language they are written in", async () => {
    vi.mocked(locale).mockResolvedValue("ar");
    const fn = mockFetch();
    await getMovieReviews(13);
    await getTvShowReviews(1399);
    expect(params(fn, 0).get("language")).toBe("en-US");
    expect(params(fn, 1).get("language")).toBe("en-US");
  });
});
