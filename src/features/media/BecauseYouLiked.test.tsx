import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import BecauseYouLiked from "@/features/media/BecauseYouLiked";
import type { MediaSummary, Paginated } from "@/lib/types";

// Signed out: no seen marks, and no QueryClient needed.
vi.mock("@/features/library/useSeenKeys", () => ({ useSeenKeys: () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: vi.fn() }));
vi.mock("@/lib/actions/ratings", () => ({ getRatingSeeds: vi.fn(), getRatingMap: vi.fn() }));
vi.mock("@/lib/actions/favorites", () => ({ getFavorites: vi.fn() }));
vi.mock("@/lib/actions/watchStatus", () => ({ getWatchedKeys: vi.fn() }));
vi.mock("@/lib/tmdb/recommendations", () => ({
  getMovieRecommendations: vi.fn(),
  getTvRecommendations: vi.fn(),
}));

import { currentUserId } from "@/lib/auth/currentUserId";
import { getRatingMap, getRatingSeeds } from "@/lib/actions/ratings";
import { getFavorites } from "@/lib/actions/favorites";
import { getWatchedKeys } from "@/lib/actions/watchStatus";
import { getMovieRecommendations, getTvRecommendations } from "@/lib/tmdb/recommendations";

const mockCurrentUserId = vi.mocked(currentUserId);
const mockGetSeeds = vi.mocked(getRatingSeeds);
const mockGetMap = vi.mocked(getRatingMap);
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
  ({ mediaType, tmdbId, title, value }) as Awaited<ReturnType<typeof getRatingSeeds>>[number];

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

// Mirrors the DB: the seed query is the newest >= 8 rows; the map holds every rating.
function setRatings(rows: ReturnType<typeof rating>[]) {
  mockGetSeeds.mockResolvedValue(rows.filter((r) => r.value >= 8).slice(0, 2));
  mockGetMap.mockResolvedValue(Object.fromEntries(rows.map((r) => [`${r.mediaType}:${r.tmdbId}`, r.value])));
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  mockCurrentUserId.mockResolvedValue("u1");
  setRatings([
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
    expect(mockGetSeeds).not.toHaveBeenCalled();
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

  it("reads only what it needs: MAX_SEEDS rating rows, the key map, a bounded favorites slice, watched keys", async () => {
    setRatings([rating("movie", 1, "Low", 3), rating("movie", 2, "Low2", 5)]);
    await BecauseYouLiked();
    expect(mockGetSeeds).toHaveBeenCalledWith(2);
    expect(mockGetMap).toHaveBeenCalledTimes(1);
    // MAX_SEEDS plus the two low-rated keys a favorite may have to skip
    expect(mockGetFavorites).toHaveBeenCalledWith(4);
    expect(mockGetWatchedKeys).toHaveBeenCalledTimes(1);
  });

  it("does not top a seed up from a favorite the user rated below 8", async () => {
    setRatings([rating("movie", 603, "The Matrix", 9), rating("movie", 5, "Meh", 4)]);
    mockGetFavorites.mockResolvedValue([
      { mediaType: "movie", tmdbId: 5, title: "Meh" },
      { mediaType: "movie", tmdbId: 6, title: "Fav" },
    ] as never);
    mockMovieRecs.mockResolvedValueOnce(recs(100) as never).mockResolvedValueOnce(recs(300) as never);
    await renderRows();
    expect(screen.getByRole("heading", { name: "Because you liked Fav" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Because you liked Meh" })).not.toBeInTheDocument();
  });

  it("leaves out titles the user has rated or watched", async () => {
    setRatings([rating("movie", 603, "The Matrix", 9), rating("movie", 10, "Rated", 5)]);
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
    mockGetSeeds.mockRejectedValue(new Error("db down"));
    expect(await BecauseYouLiked()).toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it("renders nothing for a signed-in user with an empty library", async () => {
    setRatings([]);
    expect(await BecauseYouLiked()).toBeNull();
    expect(mockMovieRecs).not.toHaveBeenCalled();
  });
});
