import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { CustomListItem, Favorite, Rating, WatchStatus } from "@prisma/client";

// The four library grids hand the titles they just fetched, which are TMDB's in the page's language, to
// rememberShownTitles, so browsing fills TitleName for rows saved before it existed (src/lib/titleNames.ts).
const m = vi.hoisted(() => ({ remember: vi.fn(), movie: vi.fn(), tv: vi.fn() }));
vi.mock("@/lib/titleNames", () => ({ rememberShownTitles: m.remember }));
vi.mock("@/lib/tmdb/movies", () => ({ getMovieDetails: m.movie }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails: m.tv }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "ar", getTranslations: async () => (key: string) => key }));
vi.mock("@/features/media/MediaCard", () => ({ default: ({ media }: { media: { title: string } }) => <p>{media.title}</p> }));
vi.mock("@/features/lists/RemoveFromListButton", () => ({ default: () => null }));

import FavoritesGrid from "@/features/favorites/FavoritesGrid";
import WatchStatusGrid from "@/features/library/WatchStatusGrid";
import ListItemsGrid from "@/features/lists/ListItemsGrid";
import RatedGrid from "@/features/ratings/RatedGrid";

const rows = [
  { id: "a", mediaType: "movie", tmdbId: 550, title: "Fight Club (stored)", value: 9 },
  { id: "b", mediaType: "tv", tmdbId: 1438, title: "The Wire (stored)", value: 8 },
  { id: "c", mediaType: "movie", tmdbId: 404, title: "Gone (stored)", value: 7 },
];

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  m.movie.mockImplementation(async (id: number) => {
    if (id === 404) throw new Error("TMDB 404");
    return { mediaType: "movie", id, title: "نادي القتال" };
  });
  m.tv.mockImplementation(async (id: number) => ({ mediaType: "tv", id, title: "ذا واير" }));
});

describe("a library grid remembers the titles it shows", () => {
  it.each([
    ["WatchStatusGrid", () => WatchStatusGrid({ items: rows as unknown as WatchStatus[] })],
    ["RatedGrid", () => RatedGrid({ rows: rows as unknown as Rating[] })],
    ["FavoritesGrid", () => FavoritesGrid({ favorites: rows as unknown as Favorite[] })],
    ["ListItemsGrid", () => ListItemsGrid({ listId: "l1", items: rows as unknown as CustomListItem[] })],
  ])("%s: TMDB's titles in the page's language, only for the rows that loaded, once", async (_, grid) => {
    const { container } = render(await grid());
    expect(Array.from(container.querySelectorAll("p"), (p) => p.textContent)).toEqual(["نادي القتال", "ذا واير"]);
    expect(m.remember).toHaveBeenCalledTimes(1);
    const [shown, locale] = m.remember.mock.calls[0];
    expect(shown.map((s: { mediaType: string; id: number; title: string }) => [s.mediaType, s.id, s.title])).toEqual([
      ["movie", 550, "نادي القتال"],
      ["tv", 1438, "ذا واير"],
    ]);
    expect(locale).toBe("ar");
    // Any order but the title's: the names are stored.
    expect(m.remember.mock.calls[0][2] ?? false).toBe(false);
  });

  // FavoritesGrid is not here: /favorites has no pages, so nothing can be skipped.
  it.each([
    ["WatchStatusGrid", () => WatchStatusGrid({ items: rows as unknown as WatchStatus[], titleOrder: true })],
    ["RatedGrid", () => RatedGrid({ rows: rows as unknown as Rating[], titleOrder: true })],
    ["ListItemsGrid", () => ListItemsGrid({ listId: "l1", items: rows as unknown as CustomListItem[], titleOrder: true })],
  ])("%s: says so when its page is in title order, where the names must not be stored", async (_, grid) => {
    render(await grid());
    expect(m.remember).toHaveBeenCalledTimes(1);
    expect(m.remember.mock.calls[0][2]).toBe(true);
  });
});
