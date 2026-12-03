import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./movies", () => ({ getMovies: vi.fn() }));
vi.mock("./series", () => ({ getTvShows: vi.fn() }));

import { getHomeSliderItems } from "./homeSlider";
import { getMovies } from "./movies";
import { getTvShows } from "./series";

const page = (mediaType: "movie" | "tv", n: number) => ({
  items: Array.from({ length: n }, (_, i) => ({ id: i + 1, mediaType, title: `${mediaType}${i}` })),
});
const ids = (xs: { mediaType: string; id: number }[]) => xs.map((x) => `${x.mediaType}${x.id}`);

afterEach(() => vi.restoreAllMocks());

describe("getHomeSliderItems", () => {
  it("alternates movie and series, capped at 20", async () => {
    vi.mocked(getMovies).mockResolvedValue(page("movie", 20) as never);
    vi.mocked(getTvShows).mockResolvedValue(page("tv", 20) as never);
    const out = await getHomeSliderItems();
    expect(out).toHaveLength(20);
    expect(ids(out).slice(0, 4)).toEqual(["movie1", "tv1", "movie2", "tv2"]);
  });

  it("uses the other side alone when one fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(getMovies).mockRejectedValue(new Error("boom"));
    vi.mocked(getTvShows).mockResolvedValue(page("tv", 20) as never);
    expect(ids(await getHomeSliderItems())).toEqual(ids(page("tv", 20).items as never));
    expect(warn).toHaveBeenCalled();
  });

  it("throws the movies error when both fail", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = new Error("movies down");
    vi.mocked(getMovies).mockRejectedValue(err);
    vi.mocked(getTvShows).mockRejectedValue(new Error("tv down"));
    await expect(getHomeSliderItems()).rejects.toBe(err);
  });
});
