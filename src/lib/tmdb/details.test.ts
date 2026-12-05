import { afterEach, describe, expect, it, vi } from "vitest";
import { getDetailsSettled, mapSettled } from "./details";

const getMovieDetails = vi.fn();
const getTvShowDetails = vi.fn();
vi.mock("./movies", () => ({ getMovieDetails: (id: number) => getMovieDetails(id) }));
vi.mock("./series", () => ({ getTvShowDetails: (id: number) => getTvShowDetails(id) }));

afterEach(() => vi.clearAllMocks());

describe("mapSettled", () => {
  it("keeps input order, never runs more than 8 at once, and drops failures with one warning each", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let inFlight = 0;
    let peak = 0;
    const items = Array.from({ length: 30 }, (_, i) => i);
    const out = await mapSettled(
      items,
      async (n) => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        // Later items finish first, so order can only come from the index bookkeeping.
        await new Promise((r) => setTimeout(r, 30 - n));
        inFlight--;
        if (n % 10 === 3) throw new Error(`boom ${n}`);
        return n * 2;
      },
      (n) => `item ${n}`,
    );
    expect(peak).toBe(8);
    expect(out.map((o) => o.item)).toEqual(items.filter((n) => n % 10 !== 3));
    expect(out.every((o) => o.value === o.item * 2)).toBe(true);
    expect(warn.mock.calls.map((c) => c[0])).toEqual(["item 3 unavailable", "item 13 unavailable", "item 23 unavailable"]);
  });

  it("never has more than `concurrency` calls in flight when one is given", async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapSettled(
      Array.from({ length: 20 }, (_, i) => i),
      async (n) => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 2));
        inFlight--;
        return n;
      },
      String,
      4,
    );
    expect(peak).toBe(4);
    expect(out.map((o) => o.value)).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });

  it("returns an empty list for no items without calling fn", async () => {
    const fn = vi.fn();
    expect(await mapSettled([], fn, String)).toEqual([]);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("getDetailsSettled", () => {
  it("never runs more than 8 lookups at once and still returns every row in order", async () => {
    let inFlight = 0;
    let peak = 0;
    getMovieDetails.mockImplementation(async (id: number) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 1));
      inFlight--;
      return { id };
    });
    const rows = Array.from({ length: 50 }, (_, i) => ({ mediaType: "movie", tmdbId: i }));
    const out = await getDetailsSettled(rows, "favorite");
    expect(peak).toBe(8);
    expect(out.map((o) => o.row.tmdbId)).toEqual(rows.map((r) => r.tmdbId));
  });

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
