import { describe, expect, it } from "vitest";
import { WATCHLIST_TABS, isWatchState, parseWatchlistTab } from "./watchlistTabs";

describe("watchlistTabs", () => {
  it("lists Watchlist then Watched", () => {
    expect(WATCHLIST_TABS.map((t) => t.id)).toEqual(["watchlist", "watched"]);
  });
  it("parses a known tab", () => {
    expect(parseWatchlistTab("watched")).toBe("watched");
  });
  it("falls back to watchlist for a missing, unknown or not-yet-enabled tab", () => {
    // the integration pass removes "rated" from this list when it adds the Rated entry
    for (const raw of [undefined, "", "bogus", "WATCHED", "rated"]) {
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
