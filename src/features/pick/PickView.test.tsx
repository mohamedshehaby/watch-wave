import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const m = vi.hoisted(() => ({
  getCurrentUser: vi.fn(), getWatchlistHead: vi.fn(), getWatchStatusCounts: vi.fn(),
  getMovieDetails: vi.fn(), getTvShowDetails: vi.fn(), getWhereToWatch: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: m.getCurrentUser }));
vi.mock("@/lib/actions/watchStatus", () => ({
  getWatchlistHead: m.getWatchlistHead, getWatchStatusCounts: m.getWatchStatusCounts,
}));
// The real mapSettled and getRowDetails run on top of these.
vi.mock("@/lib/tmdb/movies", () => ({ getMovieDetails: m.getMovieDetails }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails: m.getTvShowDetails }));
vi.mock("@/lib/tmdb/providers", () => ({ getWhereToWatch: m.getWhereToWatch }));
vi.mock("@/features/pick/PickCard", () => ({
  default: (p: { titles: { id: number }[]; empty: React.ReactNode }) =>
    p.titles.length ? <div data-testid="ids">{p.titles.map((t) => t.id).sort().join(",")}</div> : p.empty,
}));
vi.mock("@/features/pick/PickFilters", () => ({
  default: (p: unknown) => <div data-testid="filters">{JSON.stringify(p)}</div>,
}));

import PickView, { PickResults } from "@/features/pick/PickView";

const movie = (id: number, over = {}) => ({
  mediaType: "movie", id, title: `M${id}`, overview: "", releaseDate: "2020-01-01", rating: 7, genres: ["Drama"],
  posterPath: null, backdropPath: null, runtime: 100, ...over,
});
const prefs = { region: "GB", providerIds: [8] };
const watchlist = (media: ReturnType<typeof movie>[], total = media.length) => {
  m.getWatchlistHead.mockResolvedValue(media.map(({ id }) => ({ mediaType: "movie", tmdbId: id })));
  m.getWatchStatusCounts.mockResolvedValue({ watchlist: total, watched: 0 });
  m.getMovieDetails.mockImplementation(async (id: number) => media.find((x) => x.id === id));
};
const filters = () => JSON.parse(screen.getByTestId("filters").textContent!);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("PickView", () => {
  it("redirects to /auth signed out, before any read", async () => {
    m.getCurrentUser.mockResolvedValue(null);
    await expect(PickView({ query: {} })).rejects.toThrow("REDIRECT:/auth");
    expect(m.getWatchlistHead).not.toHaveBeenCalled();
  });
});

describe("PickResults", () => {
  it("offers the released titles, makes no providers lookup without services and ignores services=mine", async () => {
    watchlist([movie(1), movie(2, { releaseDate: "2999-01-01" }), movie(3, { releaseDate: "" }), movie(4, { genres: ["Comedy"] })]);
    render(await PickResults({ query: { services: "mine" }, prefs: null }));
    expect(m.getWatchlistHead).toHaveBeenCalledWith(200);
    expect(screen.getByTestId("ids")).toHaveTextContent("1,4");
    expect(filters()).toEqual({ query: {}, genres: ["Comedy", "Drama"], hasServices: false });
    expect(m.getWhereToWatch).not.toHaveBeenCalled();
    expect(screen.queryByText(/added most recently/)).toBeNull();
  });

  it("applies the filters and drops a genre no candidate has", async () => {
    watchlist([movie(1, { runtime: 80 }), movie(2, { runtime: 150 }), movie(3, { runtime: null })]);
    render(await PickResults({ query: { time: 90, genre: "Western" }, prefs: null }));
    expect(screen.getByTestId("ids")).toHaveTextContent(/^1$/);
    expect(filters().query).toEqual({ time: 90 });
  });

  // On /ar TMDB answers with Arabic genre names, and the URL's genre was taken from them: both sides of the
  // comparison are in the page's language. A name left over from the other language is dropped, not matched.
  it("matches the URL's genre against the candidates' names in the same language", async () => {
    watchlist([movie(1, { genres: ["دراما"] }), movie(2, { genres: ["كوميديا"] })]);
    const arabic = render(await PickResults({ query: { genre: "دراما" }, prefs: null }));
    expect(screen.getByTestId("ids")).toHaveTextContent(/^1$/);
    expect(filters()).toMatchObject({ query: { genre: "دراما" }, genres: ["دراما", "كوميديا"] });
    arabic.unmount();
    render(await PickResults({ query: { genre: "Drama" }, prefs: null }));
    expect(screen.getByTestId("ids")).toHaveTextContent("1,2");
    expect(filters().query).toEqual({});
  });

  it("services=mine keeps only titles known to be on them", async () => {
    watchlist([movie(1), movie(2), movie(3)]);
    m.getWhereToWatch.mockImplementation(async (_t: string, id: number) => {
      if (id === 3) throw new Error("down");
      return { yours: id === 1 ? [{ id: 8, name: "Netflix", logoPath: null, priority: 1 }] : [] };
    });
    render(await PickResults({ query: { services: "mine" }, prefs }));
    expect(m.getWhereToWatch).toHaveBeenCalledWith("movie", 1, prefs);
    expect(screen.getByTestId("ids")).toHaveTextContent(/^1$/);
  });

  it("works with the rest when some lookups fail, and throws when all do", async () => {
    watchlist([movie(1), movie(2)]);
    m.getMovieDetails.mockImplementation(async (id: number) => {
      if (id === 1) throw new Error("down");
      return movie(2);
    });
    render(await PickResults({ query: {}, prefs: null }));
    expect(screen.getByTestId("ids")).toHaveTextContent(/^2$/);
    m.getMovieDetails.mockRejectedValue(new Error("down"));
    await expect(PickResults({ query: {}, prefs: null })).rejects.toThrow("Could not load any Watchlist title");
  });

  it("when every providers lookup fails, throws for services=mine only", async () => {
    watchlist([movie(1)]);
    m.getWhereToWatch.mockRejectedValue(new Error("down"));
    await expect(PickResults({ query: { services: "mine" }, prefs })).rejects.toThrow("streams");
    render(await PickResults({ query: {}, prefs }));
    expect(screen.getByTestId("ids")).toHaveTextContent(/^1$/);
  });

  it("says when only the newest 200 were considered", async () => {
    watchlist([movie(1)], 201);
    render(await PickResults({ query: {}, prefs: null }));
    expect(screen.getByText("Picked from the 200 titles you added most recently.")).toBeInTheDocument();
  });

  it("has an empty state for no titles, none released and no matches", async () => {
    watchlist([]);
    const empty = render(await PickResults({ query: {}, prefs: null }));
    expect(screen.getByRole("link", { name: "See what's trending" })).toHaveAttribute("href", "/trending");
    expect(screen.queryByTestId("filters")).toBeNull();
    empty.unmount();

    watchlist([movie(1, { releaseDate: "" })]);
    const unreleased = render(await PickResults({ query: {}, prefs: null }));
    expect(screen.getByText("Nothing on your Watchlist is out yet.")).toBeInTheDocument();
    unreleased.unmount();

    watchlist([movie(1)]);
    render(await PickResults({ query: { type: "tv" }, prefs: null }));
    expect(screen.getByText("No titles on your Watchlist match these filters.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Reset filters" })).toHaveAttribute("href", "/pick");
    expect(filters().query).toEqual({ type: "tv" });
  });
});
