import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import FavoriteGenres from "@/features/media/FavoriteGenres";
import { DEFAULT_PREFERENCES } from "@/lib/preferences";
import type { MediaSummary, MediaType, Paginated } from "@/lib/types";

// Signed out: no seen marks, and no QueryClient needed.
vi.mock("@/features/library/useSeenKeys", () => ({ useSeenKeys: () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: vi.fn() }));
vi.mock("@/lib/actions/preferences", () => ({ getPreferences: vi.fn() }));
vi.mock("@/lib/actions/ratings", () => ({ getRatingMap: vi.fn() }));
vi.mock("@/lib/actions/watchStatus", () => ({ getWatchedKeys: vi.fn() }));
vi.mock("@/lib/tmdb/discover", () => ({ discoverMovies: vi.fn(), discoverTvShows: vi.fn() }));

import { currentUserId } from "@/lib/auth/currentUserId";
import { getPreferences } from "@/lib/actions/preferences";
import { getRatingMap } from "@/lib/actions/ratings";
import { getWatchedKeys } from "@/lib/actions/watchStatus";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";

const mockUser = vi.mocked(currentUserId);
const mockPrefs = vi.mocked(getPreferences);
const mockRatings = vi.mocked(getRatingMap);
const mockWatched = vi.mocked(getWatchedKeys);
const mockMovies = vi.mocked(discoverMovies);
const mockTv = vi.mocked(discoverTvShows);

const page = (mediaType: MediaType, from: number, length = 6) =>
  ({
    items: Array.from({ length }, (_, i): MediaSummary => ({
      mediaType, id: from + i, title: `${mediaType} ${from + i}`, overview: "", posterPath: null,
      backdropPath: null, releaseDate: "2024-05-01", rating: 7, genres: [],
    })),
    page: 1, totalPages: 1, totalResults: length,
  }) as Paginated<never>;

// jsdom cannot render nested async components, so resolve each MediaGrid by hand.
async function renderRows() {
  const root = (await FavoriteGenres()) as React.ReactElement<{ children: React.ReactElement[] }> | null;
  if (!root) return false;
  const grids = await Promise.all(
    React.Children.toArray(root.props.children).map((el) => {
      const grid = el as React.ReactElement<Record<string, unknown>>;
      return (grid.type as (p: Record<string, unknown>) => Promise<React.ReactElement>)(grid.props);
    }),
  );
  render(<>{grids.map((g, i) => <React.Fragment key={i}>{g}</React.Fragment>)}</>);
  return true;
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  mockUser.mockResolvedValue("user1");
  mockPrefs.mockResolvedValue({ ...DEFAULT_PREFERENCES, movieGenreIds: [18, 28], tvGenreIds: [35] });
  mockRatings.mockResolvedValue({});
  mockWatched.mockResolvedValue([]);
  mockMovies.mockResolvedValue(page("movie", 100));
  mockTv.mockResolvedValue(page("tv", 200));
});

describe("FavoriteGenres", () => {
  it("renders nothing signed out, without reading anything", async () => {
    mockUser.mockResolvedValue(null);
    expect(await renderRows()).toBe(false);
    expect(mockPrefs).not.toHaveBeenCalled();
    expect(mockMovies).not.toHaveBeenCalled();
  });

  it("renders nothing, and asks TMDB nothing, with no favorite genres", async () => {
    mockPrefs.mockResolvedValue(DEFAULT_PREFERENCES);
    expect(await renderRows()).toBe(false);
    expect(mockMovies).not.toHaveBeenCalled();
    expect(mockTv).not.toHaveBeenCalled();
    expect(mockRatings).not.toHaveBeenCalled();
  });

  it("shows one row of four per media type, one discover call each with the genres OR-ed", async () => {
    await renderRows();
    expect(mockMovies).toHaveBeenCalledExactlyOnceWith({ genreId: [18, 28] });
    expect(mockTv).toHaveBeenCalledExactlyOnceWith({ genreId: [35] });
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Movies from your favorite genres", "Series from your favorite genres"]);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("aria-label"))).toEqual([
      "movie 100", "movie 101", "movie 102", "movie 103", "tv 200", "tv 201", "tv 202", "tv 203",
    ]);
  });

  it("asks only for the type that has genres", async () => {
    mockPrefs.mockResolvedValue({ ...DEFAULT_PREFERENCES, tvGenreIds: [35] });
    await renderRows();
    expect(mockMovies).not.toHaveBeenCalled();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Series from your favorite genres"]);
  });

  it("drops titles the user rated or watched", async () => {
    mockRatings.mockResolvedValue({ "movie:100": 9 });
    mockWatched.mockResolvedValue(["movie:101", "tv:100"]);
    await renderRows();
    expect(screen.getAllByRole("link").slice(0, 4).map((l) => l.getAttribute("aria-label"))).toEqual([
      "movie 102", "movie 103", "movie 104", "movie 105",
    ]);
  });

  it("hides a row with fewer than four titles left", async () => {
    mockWatched.mockResolvedValue(["movie:100", "movie:101", "movie:102"]);
    await renderRows();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Series from your favorite genres"]);
  });

  it("warns and renders nothing when anything fails", async () => {
    mockMovies.mockRejectedValue(new Error("upstream down"));
    expect(await renderRows()).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    mockPrefs.mockRejectedValue(new Error("db down"));
    expect(await renderRows()).toBe(false);
  });

  it("has Arabic headings", async () => {
    const { createTranslator } = await import("use-intl/core");
    const { messages } = await import("@/i18n/messages");
    const ar = createTranslator({ locale: "ar", messages: messages.ar, namespace: "media.home" });
    expect(ar("favoriteGenresMovies")).toBe("أفلام من أنواعك المفضّلة");
    expect(ar("favoriteGenresSeries")).toBe("مسلسلات من أنواعك المفضّلة");
  });
});
