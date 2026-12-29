import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { getLocale } from "next-intl/server";
import FavoritesView from "@/features/favorites/FavoritesView";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
const getCurrentUser = vi.fn();
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: () => getCurrentUser() }));
const getFavorites = vi.fn();
vi.mock("@/lib/actions/favorites", () => ({ getFavorites: (...a: unknown[]) => getFavorites(...a) }));
const getLibraryCounts = vi.fn();
vi.mock("@/lib/actions/account", () => ({ getLibraryCounts: () => getLibraryCounts() }));
vi.mock("@/lib/actions/ratings", () => ({ getRatingMap: async () => ({}) }));
vi.mock("@/features/library/LibraryToolbar", () => ({
  default: (p: Record<string, unknown>) => <div data-testid="toolbar">{JSON.stringify(p)}</div>,
}));
vi.mock("@/features/favorites/FavoritesGrid", () => ({
  default: ({ favorites }: { favorites: unknown[] }) => <div data-testid="grid">{favorites.length}</div>,
}));

afterEach(() => vi.clearAllMocks());

describe("FavoritesView", () => {
  it("redirects to /auth signed out, before any read", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(FavoritesView({})).rejects.toThrow("REDIRECT:/auth");
    expect(getFavorites).not.toHaveBeenCalled();
  });

  it("reads in the page's own language, which title order follows", async () => {
    // English is also what the read makes of a missing locale: only another language shows the page passes its own.
    vi.mocked(getLocale).mockResolvedValueOnce("ar");
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getFavorites.mockResolvedValue([1]);
    await FavoritesView({ find: { sort: "title" } });
    expect(getFavorites).toHaveBeenCalledWith(undefined, { sort: "title" }, "ar");
  });

  it.each([
    ["matches", [1, 2], { q: "a" }, 2, true, true],
    ["no match among some favorites", [], { q: "a" }, 5, true, false],
    ["a search with no favorites left", [], { q: "a" }, 0, false, true],
    ["no favorites", [], {}, 0, false, true],
  ])("%s", async (_name, rows, find, all, toolbar, grid) => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getFavorites.mockResolvedValue(rows);
    getLibraryCounts.mockResolvedValue({ favorites: all });
    render(await FavoritesView({ find }));
    expect(getFavorites).toHaveBeenCalledWith(undefined, find, "en");
    // The page's title, and its only h1.
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["My Favorites"]);
    expect(screen.queryAllByTestId("toolbar")).toHaveLength(toolbar ? 1 : 0);
    expect(screen.queryAllByTestId("grid")).toHaveLength(grid ? 1 : 0);
    expect(getLibraryCounts).toHaveBeenCalledTimes(rows.length === 0 && "q" in find ? 1 : 0);
  });
});
