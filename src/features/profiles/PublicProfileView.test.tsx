import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import PublicProfileView from "@/features/profiles/PublicProfileView";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
const getPublicProfile = vi.fn();
vi.mock("@/lib/queries/publicProfile", () => ({ getPublicProfile: (...a: unknown[]) => getPublicProfile(...a) }));

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const MATRIX = { mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/m.jpg" };
const WIRE = { mediaType: "tv", tmdbId: 1438, title: "The Wire", posterPath: null };
const profile = (over: object = {}) => ({
  name: "Dana",
  isOwner: false,
  counts: { movies: 3, series: 1, episodes: 40, ratings: 2 },
  topRated: [{ ...MATRIX, value: 10 }],
  recent: [WIRE],
  ...over,
});
const show = async (over?: object) => {
  getPublicProfile.mockResolvedValue(profile(over));
  render(await PublicProfileView({ token: TOKEN }));
};

afterEach(() => vi.clearAllMocks());

describe("PublicProfileView", () => {
  it("is a 404 for a malformed, unknown or revoked token", async () => {
    getPublicProfile.mockResolvedValue(null);
    await expect(PublicProfileView({ token: "x" })).rejects.toThrow("NOT_FOUND");
  });

  it("shows the name in the heading, four counts and both rows, with localizable detail links", async () => {
    await show();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Picks by Dana");
    expect(h1.querySelector("bdi")).toHaveTextContent("Dana");
    const tiles = Array.from(document.querySelectorAll("[data-stat]")).map((el) => [el.getAttribute("data-stat"), el.getAttribute("data-value")]);
    expect(tiles).toEqual([["movies", "3"], ["series", "1"], ["episodes", "40"], ["ratings", "2"]]);
    expect(screen.getByText("Episodes watched")).toBeInTheDocument();
    const top = document.querySelector('[data-profile-section="top-rated"]') as HTMLElement;
    expect(within(top).getByRole("heading", { name: "Top rated" })).toBeInTheDocument();
    expect(within(top).getByRole("link", { name: /The Matrix/ })).toHaveAttribute("href", "/movies/603");
    // The rating is the owner's, so it is not named "Your rating".
    expect(within(top).getByRole("img", { name: "Rated 10 out of 10" })).toBeInTheDocument();
    expect(within(top).queryByRole("img", { name: /Your rating/ })).not.toBeInTheDocument();
    const recent = document.querySelector('[data-profile-section="recent"]') as HTMLElement;
    expect(within(recent).getByRole("link", { name: /The Wire/ })).toHaveAttribute("href", "/series/1438");
    expect(screen.getByText("A profile on Watch Wave")).toBeInTheDocument();
    expect(screen.queryByText(/This is your public profile/)).not.toBeInTheDocument();
  });

  it("hides an empty row", async () => {
    await show({ topRated: [], counts: { movies: 0, series: 1, episodes: 0, ratings: 0 } });
    expect(document.querySelector('[data-profile-section="top-rated"]')).toBeNull();
    expect(document.querySelector('[data-profile-section="recent"]')).not.toBeNull();
  });

  it("says “Nothing here yet.” for an empty library, with no tiles or rows", async () => {
    await show({ topRated: [], recent: [], counts: { movies: 0, series: 0, episodes: 0, ratings: 0 } });
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
    expect(document.querySelector("[data-stat]")).toBeNull();
    expect(document.querySelector("[data-profile-section]")).toBeNull();
  });

  it("only the owner gets the line pointing to the account page", async () => {
    await show({ isOwner: true });
    expect(screen.getByText(/This is your public profile\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Turn it off on your account page" })).toHaveAttribute("href", "/profiles#public-profile");
  });
});
