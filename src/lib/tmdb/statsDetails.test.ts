import { afterEach, describe, expect, it, vi } from "vitest";
import { getStatsDetails } from "./statsDetails";
import { getMovieDetails } from "./movies";
import { getTvShowDetails } from "./series";
import { getSeasonDetails } from "./seasons";

vi.mock("./movies", () => ({ getMovieDetails: vi.fn() }));
vi.mock("./series", () => ({ getTvShowDetails: vi.fn() }));
vi.mock("./seasons", () => ({ getSeasonDetails: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("getStatsDetails", () => {
  it("runs every lookup through one pool of 8 and keys the results", async () => {
    let inFlight = 0;
    let peak = 0;
    const timed = async <T,>(value: T) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return value;
    };
    vi.mocked(getMovieDetails).mockImplementation((id) => timed({ id: Number(id), runtime: 100 } as never));
    vi.mocked(getTvShowDetails).mockImplementation((id) => timed({ id: Number(id), title: `Show ${id}` } as never));
    vi.mocked(getSeasonDetails).mockImplementation((showId, n) =>
      timed({ episodes: [{ episodeNumber: 1, runtime: Number(showId) + Number(n) }] } as never),
    );

    const out = await getStatsDetails({
      movies: [1, 2, 3, 4, 5, 6],
      shows: [20, 21, 22],
      seasons: [{ showId: 20, seasonNumber: 1 }, { showId: 20, seasonNumber: 2 }, { showId: 21, seasonNumber: 1 }],
      totals: { movies: 6, shows: 3 },
    });

    expect(peak).toBe(8);
    expect(Array.from(out.movies.keys())).toEqual([1, 2, 3, 4, 5, 6]);
    expect(out.shows.get(21)).toEqual({ id: 21, title: "Show 21" });
    expect(out.seasons.get("20:2")).toEqual([{ episodeNumber: 1, runtime: 22 }]);
    expect(out.seasons.size).toBe(3);
  });

  it("drops failed lookups with one warning each", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(getMovieDetails).mockRejectedValue(new Error("404"));
    vi.mocked(getTvShowDetails).mockResolvedValue({ id: 7 } as never);
    vi.mocked(getSeasonDetails).mockRejectedValue(new Error("down"));

    const out = await getStatsDetails({
      movies: [1],
      shows: [7],
      seasons: [{ showId: 7, seasonNumber: 3 }],
      totals: { movies: 1, shows: 1 },
    });

    expect(out.movies.size).toBe(0);
    expect(out.shows.size).toBe(1);
    expect(out.seasons.size).toBe(0);
    expect(warn.mock.calls.map((c) => c[0])).toEqual(["stats movie:1 unavailable", "stats season 7:3 unavailable"]);
  });

  it("calls TMDB for nothing when the plan is empty", async () => {
    const out = await getStatsDetails({ movies: [], shows: [], seasons: [], totals: { movies: 0, shows: 0 } });
    expect(out.movies.size + out.shows.size + out.seasons.size).toBe(0);
    expect(getMovieDetails).not.toHaveBeenCalled();
    expect(getTvShowDetails).not.toHaveBeenCalled();
    expect(getSeasonDetails).not.toHaveBeenCalled();
  });
});
