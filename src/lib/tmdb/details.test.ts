import { afterEach, describe, expect, it, vi } from "vitest";
import { getDetailsSettled } from "./details";

const getMovieDetails = vi.fn();
const getTvShowDetails = vi.fn();
vi.mock("./movies", () => ({ getMovieDetails: (id: number) => getMovieDetails(id) }));
vi.mock("./series", () => ({ getTvShowDetails: (id: number) => getTvShowDetails(id) }));

afterEach(() => vi.clearAllMocks());

describe("getDetailsSettled", () => {
  it("routes movies and tv to their fetchers and keeps row order", async () => {
    getMovieDetails.mockResolvedValue({ id: 1 });
    getTvShowDetails.mockResolvedValue({ id: 2 });
    const rows = [
      { mediaType: "tv", tmdbId: 2 },
      { mediaType: "movie", tmdbId: 1 },
    ];
    const out = await getDetailsSettled(rows, "favorite");
    expect(out).toEqual([
      { row: rows[0], media: { id: 2 } },
      { row: rows[1], media: { id: 1 } },
    ]);
    expect(getMovieDetails).toHaveBeenCalledWith(1);
    expect(getTvShowDetails).toHaveBeenCalledWith(2);
  });

  it("warns once for a rejected fetch and drops it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getMovieDetails.mockRejectedValue(new Error("404"));
    getTvShowDetails.mockResolvedValue({ id: 2 });
    const rows = [
      { mediaType: "movie", tmdbId: 1 },
      { mediaType: "tv", tmdbId: 2 },
    ];
    const out = await getDetailsSettled(rows, "rating");
    expect(out).toEqual([{ row: rows[1], media: { id: 2 } }]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toBe("rating movie:1 unavailable");
  });
});
