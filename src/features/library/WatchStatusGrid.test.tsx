import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { WatchStatus } from "@prisma/client";
import WatchStatusGrid from "@/features/library/WatchStatusGrid";
import type { MediaSummary } from "@/lib/types";

// Signed out: no seen marks, and no QueryClient needed.
vi.mock("@/features/library/useSeenKeys", () => ({ useSeenKeys: () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const getMovieDetails = vi.fn();
const getTvShowDetails = vi.fn();
vi.mock("@/lib/tmdb/movies", () => ({ getMovieDetails: (id: number) => getMovieDetails(id) }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails: (id: number) => getTvShowDetails(id) }));
const getWhereToWatch = vi.fn();
vi.mock("@/lib/tmdb/providers", () => ({ getWhereToWatch: (...a: unknown[]) => getWhereToWatch(...a) }));

const summary = (mediaType: "movie" | "tv", id: number, title: string): MediaSummary => ({
  mediaType, id, title, overview: "", posterPath: null, backdropPath: null,
  releaseDate: "2024-05-01", rating: 7, genres: [],
});
const row = (mediaType: "movie" | "tv", tmdbId: number) => ({ mediaType, tmdbId }) as WatchStatus;

afterEach(() => vi.clearAllMocks());

describe("WatchStatusGrid", () => {
  it("renders one card per row, in row order, without a favorite button", async () => {
    getTvShowDetails.mockResolvedValue(summary("tv", 51025, "Show"));
    getMovieDetails.mockResolvedValue(summary("movie", 969681, "Movie"));
    render(await WatchStatusGrid({ items: [row("tv", 51025), row("movie", 969681)] }));
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("aria-label"))).toEqual(["Show", "Movie"]);
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/series/51025", "/movies/969681"]);
    expect(screen.queryByRole("button", { name: /favorites/ })).not.toBeInTheDocument();
  });

  it("passes each card its rating from ratingMap", async () => {
    getTvShowDetails.mockResolvedValue(summary("tv", 51025, "Show"));
    getMovieDetails.mockResolvedValue(summary("movie", 969681, "Movie"));
    render(
      await WatchStatusGrid({
        items: [row("tv", 51025), row("movie", 969681)],
        ratingMap: { "movie:969681": 7 },
      }),
    );
    expect(screen.getAllByRole("img", { name: /^Your rating/ })).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Your rating: 7 out of 10" })).toBeInTheDocument();
  });

  it("skips a row whose TMDB lookup fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getMovieDetails.mockRejectedValue(new Error("404"));
    getTvShowDetails.mockResolvedValue(summary("tv", 51025, "Show"));
    render(await WatchStatusGrid({ items: [row("movie", 969681), row("tv", 51025)] }));
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("says the titles could not be loaded when every lookup fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getMovieDetails.mockRejectedValue(new Error("404"));
    render(await WatchStatusGrid({ items: [row("movie", 969681)] }));
    expect(screen.getByText("Could not load these titles right now.")).toBeInTheDocument();
  });

  describe("with the user's services", () => {
    const prefs = { region: "GB", providerIds: [8] };
    const netflix = { id: 8, name: "Netflix", logoPath: "/n.png", priority: 1 };

    it("never looks up providers without prefs", async () => {
      getMovieDetails.mockResolvedValue(summary("movie", 969681, "Movie"));
      render(await WatchStatusGrid({ items: [row("movie", 969681)] }));
      expect(getWhereToWatch).not.toHaveBeenCalled();
    });

    it("badges the titles on the user's services and leaves the others plain", async () => {
      getTvShowDetails.mockResolvedValue(summary("tv", 51025, "Show"));
      getMovieDetails.mockResolvedValue(summary("movie", 969681, "Movie"));
      getWhereToWatch.mockImplementation(async (type: string) => ({
        providers: { link: null, flatrate: [], rent: [], buy: [] },
        yours: type === "tv" ? [netflix] : [],
      }));
      render(await WatchStatusGrid({ items: [row("tv", 51025), row("movie", 969681)], prefs }));
      expect(getWhereToWatch).toHaveBeenCalledWith("tv", 51025, prefs);
      expect(getWhereToWatch).toHaveBeenCalledWith("movie", 969681, prefs);
      expect(screen.getAllByRole("img", { name: /^On your services/ })).toHaveLength(1);
      expect(screen.getByRole("img", { name: "On your services: Netflix" })).toBeInTheDocument();
    });

    it("keeps the card and drops only the badge when the providers lookup fails", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      getMovieDetails.mockResolvedValue(summary("movie", 969681, "Movie"));
      getWhereToWatch.mockRejectedValue(new Error("tmdb down"));
      render(await WatchStatusGrid({ items: [row("movie", 969681)], prefs }));
      expect(screen.getByRole("link", { name: "Movie" })).toBeInTheDocument();
      expect(screen.queryByRole("img", { name: /^On your services/ })).not.toBeInTheDocument();
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });
});
