import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import BecauseYouLiked from "@/features/media/BecauseYouLiked";
import type { MediaSummary, Paginated } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: vi.fn() }));
vi.mock("@/lib/actions/ratings", () => ({ getRatings: vi.fn(), getRatingMap: vi.fn() }));
vi.mock("@/lib/actions/favorites", () => ({ getFavorites: vi.fn() }));
vi.mock("@/lib/actions/watchStatus", () => ({ getWatchedKeys: vi.fn() }));
vi.mock("@/lib/tmdb/recommendations", () => ({
  getMovieRecommendations: vi.fn(),
  getTvRecommendations: vi.fn(),
}));

import { currentUserId } from "@/lib/auth/currentUserId";
import { getRatingMap, getRatings } from "@/lib/actions/ratings";
import { getFavorites } from "@/lib/actions/favorites";
import { getWatchedKeys } from "@/lib/actions/watchStatus";
import { getMovieRecommendations, getTvRecommendations } from "@/lib/tmdb/recommendations";

const mockCurrentUserId = vi.mocked(currentUserId);
const mockGetRatings = vi.mocked(getRatings);
const mockGetFavorites = vi.mocked(getFavorites);
const mockGetWatchedKeys = vi.mocked(getWatchedKeys);
const mockMovieRecs = vi.mocked(getMovieRecommendations);
const mockTvRecs = vi.mocked(getTvRecommendations);

const recs = (from: number): Paginated<MediaSummary> => ({
  items: Array.from({ length: 6 }, (_, i): MediaSummary => ({
    mediaType: "movie", id: from + i, title: `Movie ${from + i}`, overview: "", posterPath: null,
    backdropPath: null, releaseDate: "2024-05-01", rating: 7, genres: [],
  })),
  page: 1, totalPages: 1, totalResults: 6,
});

const rating = (mediaType: string, tmdbId: number, title: string, value: number) =>
  ({ mediaType, tmdbId, title, value }) as Awaited<ReturnType<typeof getRatings>>[number];

// jsdom cannot render nested async components, so resolve each MediaGrid by hand.
async function renderRows() {
  const root = (await BecauseYouLiked()) as React.ReactElement<{ children: React.ReactElement[] }>;
  const grids = await Promise.all(
    React.Children.toArray(root.props.children).map((el) => {
      const grid = el as React.ReactElement<Record<string, unknown>>;
      return (grid.type as (p: Record<string, unknown>) => Promise<React.ReactElement>)(grid.props);
    }),
  );
  render(<>{grids.map((g, i) => <React.Fragment key={i}>{g}</React.Fragment>)}</>);
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  mockCurrentUserId.mockResolvedValue("u1");
  mockGetRatings.mockResolvedValue([
    rating("movie", 603, "The Matrix", 9),
    rating("tv", 1399, "Game of Thrones", 8),
  ]);
  mockGetFavorites.mockResolvedValue([]);
  mockGetWatchedKeys.mockResolvedValue([]);
  mockMovieRecs.mockResolvedValue(recs(100) as never);
  mockTvRecs.mockResolvedValue(recs(200) as never);
});

describe("BecauseYouLiked", () => {
  it("renders nothing and reads nothing when signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await BecauseYouLiked()).toBeNull();
    expect(mockGetRatings).not.toHaveBeenCalled();
    expect(mockMovieRecs).not.toHaveBeenCalled();
  });

  it("renders one row per seed with four cards each", async () => {
    await renderRows();
    expect(screen.getByRole("heading", { name: "Because you liked The Matrix" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Because you liked Game of Thrones" })).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(8);
    expect(mockMovieRecs).toHaveBeenCalledWith(603);
    expect(mockTvRecs).toHaveBeenCalledWith(1399);
    expect(screen.queryByText("See All")).not.toBeInTheDocument();
  });

  it("reads ratings, favorites and watched keys once each and never the rating map", async () => {
    await renderRows();
    expect(mockGetRatings).toHaveBeenCalledTimes(1);
    expect(mockGetFavorites).toHaveBeenCalledTimes(1);
    expect(mockGetWatchedKeys).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getRatingMap)).not.toHaveBeenCalled();
  });

  it("leaves out titles the user has rated or watched", async () => {
    mockGetRatings.mockResolvedValue([
      rating("movie", 603, "The Matrix", 9),
      rating("movie", 10, "Rated", 5),
    ]);
    mockGetWatchedKeys.mockResolvedValue(["movie:11"]);
    mockMovieRecs.mockResolvedValue(recs(10) as never);
    await renderRows();
    expect(screen.queryByRole("link", { name: "Movie 10" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Movie 11" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  it("renders the surviving row when one seed rejects", async () => {
    mockMovieRecs.mockRejectedValue(new Error("tmdb down"));
    await renderRows();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
  });

  it("renders nothing when the database read throws", async () => {
    mockGetRatings.mockRejectedValue(new Error("db down"));
    expect(await BecauseYouLiked()).toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it("renders nothing for a signed-in user with an empty library", async () => {
    mockGetRatings.mockResolvedValue([]);
    expect(await BecauseYouLiked()).toBeNull();
    expect(mockMovieRecs).not.toHaveBeenCalled();
  });
});
