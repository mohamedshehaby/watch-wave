import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RatedGrid from "./RatedGrid";
import { getRatings } from "@/lib/actions/ratings";
import { getMovieDetails } from "@/lib/tmdb/movies";
import { getTvShowDetails } from "@/lib/tmdb/series";

vi.mock("@/lib/actions/ratings", () => ({ getRatings: vi.fn() }));
vi.mock("@/lib/tmdb/movies", () => ({ getMovieDetails: vi.fn() }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails: vi.fn() }));
vi.mock("@/features/media/MediaCard", () => ({
  default: ({ media }: { media: { title: string } }) => <div data-testid="card">{media.title}</div>,
}));

const rows = [
  { mediaType: "tv", tmdbId: 51025, value: 9 },
  { mediaType: "movie", tmdbId: 969681, value: 6 },
];
const EMPTY = "You haven't rated anything yet.";

beforeEach(() => {
  vi.mocked(getRatings).mockResolvedValue(rows as never);
  vi.mocked(getTvShowDetails).mockResolvedValue({ id: 51025, mediaType: "tv", title: "Show" } as never);
  vi.mocked(getMovieDetails).mockResolvedValue({ id: 969681, mediaType: "movie", title: "Movie" } as never);
});

const cards = () => screen.getAllByTestId("card").map((c) => c.textContent);

describe("RatedGrid", () => {
  it("shows the empty state and fetches nothing when there are no ratings", async () => {
    vi.mocked(getRatings).mockResolvedValue([]);
    render(await RatedGrid());
    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(getMovieDetails).not.toHaveBeenCalled();
    expect(getTvShowDetails).not.toHaveBeenCalled();
  });

  it("renders one card per rating in getRatings order", async () => {
    render(await RatedGrid());
    expect(cards()).toEqual(["Show", "Movie"]);
  });

  it("fetches each title through the mapper for its media type", async () => {
    render(await RatedGrid());
    expect(getTvShowDetails).toHaveBeenCalledWith(51025);
    expect(getMovieDetails).toHaveBeenCalledWith(969681);
  });

  it("shows each title's own rating, in card order", async () => {
    render(await RatedGrid());
    expect(
      screen.getAllByLabelText(/^Your rating: \d+ out of 10$/).map((e) => e.getAttribute("aria-label")),
    ).toEqual(["Your rating: 9 out of 10", "Your rating: 6 out of 10"]);
  });

  it("skips a title TMDB cannot serve, warns, and keeps the survivor's own rating", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(getTvShowDetails).mockRejectedValue(new Error("404"));
    render(await RatedGrid());
    expect(cards()).toEqual(["Movie"]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Your rating: 6 out of 10")).toBeTruthy();
    expect(screen.queryByLabelText("Your rating: 9 out of 10")).toBeNull();
  });

  it("shows the empty state when every title fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(getTvShowDetails).mockRejectedValue(new Error("404"));
    vi.mocked(getMovieDetails).mockRejectedValue(new Error("404"));
    render(await RatedGrid());
    expect(screen.getByText(EMPTY)).toBeTruthy();
  });
});
