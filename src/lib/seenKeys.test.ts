import { describe, expect, it } from "vitest";
import { seenKey, toSeenMap, watchedCount, withSeen } from "@/lib/seenKeys";

describe("seenKeys", () => {
  const map = toSeenMap({ watched: ["movie:1", "tv:2"], watchlist: ["movie:3", "movie:1"] });

  it("maps keys to their status, watched winning", () => {
    expect(map.get("movie:1")).toBe("watched");
    expect(map.get("tv:2")).toBe("watched");
    expect(map.get("movie:3")).toBe("watchlist");
    expect(map.get("tv:1")).toBeUndefined();
  });

  it("withSeen sets, moves and removes without touching the original", () => {
    expect(withSeen(map, "movie:9", "watchlist").get("movie:9")).toBe("watchlist");
    expect(withSeen(map, "movie:3", "watched").get("movie:3")).toBe("watched");
    expect(withSeen(map, "movie:1", null).has("movie:1")).toBe(false);
    expect(map.get("movie:1")).toBe("watched");
    expect(map.has("movie:9")).toBe(false);
  });

  it("counts only watched keys", () => {
    expect(watchedCount(map, [seenKey("movie", 1), seenKey("movie", 3), seenKey("movie", 4)])).toBe(1);
  });
});
