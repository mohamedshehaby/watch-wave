import { describe, expect, it } from "vitest";
import { WATCHLIST_TABS, isWatchState, parseWatchlistTab } from "./watchlistTabs";

describe("watchlistTabs", () => {
  it("lists Watchlist, Watched then Rated", () => {
    expect(WATCHLIST_TABS.map((t) => t.id)).toEqual(["watchlist", "watched", "rated"]);
  });
  it("parses a known tab", () => {
    expect(parseWatchlistTab("watched")).toBe("watched");
  });
  it("parses the rated tab", () => {
    expect(parseWatchlistTab("rated")).toBe("rated");
  });
  it("still falls back to watchlist for a missing or unknown tab", () => {
    for (const raw of [undefined, "", "bogus", "WATCHED"]) {
      expect(parseWatchlistTab(raw)).toBe("watchlist");
    }
  });
  it("isWatchState accepts only watchlist and watched", () => {
    expect(isWatchState("watched")).toBe(true);
    expect(isWatchState("watchlist")).toBe(true);
    expect(isWatchState("rated")).toBe(false);
    expect(isWatchState(1)).toBe(false);
  });
});
