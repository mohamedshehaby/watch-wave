import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isRecentItem, mergeRecent, pickSummary, readRecent, recordRecent } from "@/lib/recent";
import { RECENT_KEY, RECENT_MAX, type MediaSummary, type RecentItem } from "@/lib/types";

const media = (over: Partial<MediaSummary> = {}): MediaSummary => ({
  mediaType: "movie",
  id: 42,
  title: "Test Movie",
  overview: "An overview.",
  posterPath: "/p.jpg",
  backdropPath: "/b.jpg",
  releaseDate: "2024-05-01",
  rating: 7.5,
  genres: ["Action"],
  ...over,
});

const item = (over: Partial<RecentItem> = {}): RecentItem => ({
  ...media(),
  viewedAt: "2026-09-12T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pickSummary", () => {
  it("caps genres at three, matching list cards", () => {
    const picked = pickSummary(media({ genres: ["A", "B", "C", "D", "E"] }));
    expect(picked.genres).toEqual(["A", "B", "C"]);
  });

  it("does not store the overview, which MediaCard never renders", () => {
    expect(pickSummary(media({ overview: "A long overview." })).overview).toBe("");
  });

  it("keeps exactly the nine MediaSummary fields and drops everything else", () => {
    const fat = { ...media(), runtime: 148, tagline: "extra", homepage: "https://x" };
    expect(Object.keys(pickSummary(fat as MediaSummary)).sort()).toEqual([
      "backdropPath", "genres", "id", "mediaType", "overview",
      "posterPath", "rating", "releaseDate", "title",
    ]);
  });
});

describe("mergeRecent", () => {
  it("puts a new entry first", () => {
    const older = item({ id: 1, viewedAt: "2026-09-11T00:00:00.000Z" });
    const result = mergeRecent([older], item({ id: 2 }));
    expect(result.map((r) => r.id)).toEqual([2, 1]);
  });

  it("dedupes by mediaType:id, moving the repeat to the front with the new timestamp", () => {
    const existing = [item({ id: 1 }), item({ id: 2 }), item({ id: 3 })];
    const result = mergeRecent(existing, item({ id: 3, viewedAt: "2026-09-13T00:00:00.000Z" }));
    expect(result.map((r) => r.id)).toEqual([3, 1, 2]);
    expect(result[0].viewedAt).toBe("2026-09-13T00:00:00.000Z");
    expect(result).toHaveLength(3);
  });

  it("treats the same id on different media types as different entries", () => {
    const result = mergeRecent([item({ mediaType: "movie", id: 5 })], item({ mediaType: "tv", id: 5 }));
    expect(result).toHaveLength(2);
  });

  it("caps the list at RECENT_MAX, dropping the oldest", () => {
    const existing = Array.from({ length: RECENT_MAX }, (_, i) => item({ id: i + 1 }));
    const result = mergeRecent(existing, item({ id: 999 }));
    expect(result).toHaveLength(RECENT_MAX);
    expect(result[0].id).toBe(999);
    expect(result.map((r) => r.id)).not.toContain(RECENT_MAX);
  });

  it("does not mutate the array it was given", () => {
    const existing = [item({ id: 1 })];
    mergeRecent(existing, item({ id: 2 }));
    expect(existing).toHaveLength(1);
  });
});

describe("readRecent", () => {
  it("returns an empty array when nothing is stored", () => {
    expect(readRecent()).toEqual([]);
  });

  it("returns the stored items", () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([item({ id: 7 })]));
    expect(readRecent().map((r) => r.id)).toEqual([7]);
  });

  it("returns an empty array for corrupt JSON", () => {
    window.localStorage.setItem(RECENT_KEY, "{not json");
    expect(readRecent()).toEqual([]);
  });

  it("returns an empty array when the stored value is not an array", () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify({ id: 1 }));
    expect(readRecent()).toEqual([]);
  });

  it("drops entries that are not shaped like a RecentItem", () => {
    window.localStorage.setItem(
      RECENT_KEY,
      JSON.stringify([item({ id: 1 }), { id: "nope" }, null, { ...item({ id: 2 }), genres: "Action" }]),
    );
    expect(readRecent().map((r) => r.id)).toEqual([1]);
  });

  it("returns an empty array when localStorage itself throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(readRecent()).toEqual([]);
  });
});

describe("recordRecent", () => {
  it("writes a capped, deduped, newest-first list under RECENT_KEY", () => {
    recordRecent(media({ id: 1 }), "2026-09-11T00:00:00.000Z");
    recordRecent(media({ id: 2 }), "2026-09-12T00:00:00.000Z");
    recordRecent(media({ id: 1 }), "2026-09-13T00:00:00.000Z");

    const stored = JSON.parse(window.localStorage.getItem(RECENT_KEY)!) as RecentItem[];
    expect(stored.map((r) => r.id)).toEqual([1, 2]);
    expect(stored[0].viewedAt).toBe("2026-09-13T00:00:00.000Z");
  });

  it("stamps viewedAt with the current time when none is given", () => {
    recordRecent(media());
    const stored = JSON.parse(window.localStorage.getItem(RECENT_KEY)!) as RecentItem[];
    expect(Number.isNaN(Date.parse(stored[0].viewedAt))).toBe(false);
  });

  it("stores only the MediaSummary fields plus viewedAt", () => {
    recordRecent({ ...media(), runtime: 148 } as MediaSummary);
    const stored = JSON.parse(window.localStorage.getItem(RECENT_KEY)!) as RecentItem[];
    expect(stored[0]).not.toHaveProperty("runtime");
    expect(stored[0]).toHaveProperty("viewedAt");
  });

  it("swallows a quota or security error instead of throwing", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => recordRecent(media())).not.toThrow();
  });
});

describe("isRecentItem", () => {
  it("accepts a well-formed item", () => {
    expect(isRecentItem(item())).toBe(true);
  });

  it("rejects an item without viewedAt", () => {
    expect(isRecentItem(media())).toBe(false);
  });
});
