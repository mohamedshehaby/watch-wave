import { afterEach, describe, expect, it, vi } from "vitest";
import movieReviewsFixture from "./__fixtures__/movie-reviews-969681.json";
import tvReviewsFixture from "./__fixtures__/tv-reviews-51025.json";
import { getMovieReviews, getTvShowReviews, mapReview } from "@/lib/tmdb/reviews";
import type { RawReview, RawReviewList } from "@/lib/tmdb/types.raw";

const rawMovieReviews = movieReviewsFixture as RawReviewList;
const rawTvReviews = tvReviewsFixture as RawReviewList;

afterEach(() => vi.unstubAllGlobals());

describe("mapReview", () => {
  it("maps snake_case fields, using the date-only prefix of created_at", () => {
    const raw = rawMovieReviews.results[0];
    const review = mapReview(raw);
    expect(review).toEqual({
      id: raw.id,
      author: raw.author,
      avatarPath: raw.author_details.avatar_path,
      rating: raw.author_details.rating,
      content: raw.content,
      createdAt: raw.created_at.slice(0, 10),
      url: raw.url,
    });
    expect(review.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("maps a missing rating to null", () => {
    const raw: RawReview = { ...rawMovieReviews.results[0], author_details: { ...rawMovieReviews.results[0].author_details, rating: null } };
    expect(mapReview(raw).rating).toBeNull();
  });

  it("strips the leading slash from a TMDB-mangled absolute avatar URL", () => {
    const raw: RawReview = {
      ...rawMovieReviews.results[0],
      author_details: {
        ...rawMovieReviews.results[0].author_details,
        avatar_path: "/https://secure.gravatar.com/avatar/abc.jpg",
      },
    };
    expect(mapReview(raw).avatarPath).toBe("https://secure.gravatar.com/avatar/abc.jpg");
  });

  it("keeps a normal TMDB-relative avatar path untouched", () => {
    const raw: RawReview = {
      ...rawMovieReviews.results[0],
      author_details: { ...rawMovieReviews.results[0].author_details, avatar_path: "/abc.jpg" },
    };
    expect(mapReview(raw).avatarPath).toBe("/abc.jpg");
  });

  it("maps a null avatar to null", () => {
    const raw: RawReview = {
      ...rawMovieReviews.results[0],
      author_details: { ...rawMovieReviews.results[0].author_details, avatar_path: null },
    };
    expect(mapReview(raw).avatarPath).toBeNull();
  });
});

describe("getters", () => {
  it("getMovieReviews hits /movie/:id/reviews?page=1 and maps every result", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawMovieReviews });
    vi.stubGlobal("fetch", fetchMock);
    const reviews = await getMovieReviews(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/reviews");
    expect(String(fetchMock.mock.calls[0][0])).toContain("page=1");
    expect(reviews).toHaveLength(rawMovieReviews.results.length);
  });

  it("getTvShowReviews hits /tv/:id/reviews and returns an empty array when TMDB has none", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawTvReviews });
    vi.stubGlobal("fetch", fetchMock);
    const reviews = await getTvShowReviews("51025");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/reviews");
    expect(reviews).toEqual([]);
  });
});
