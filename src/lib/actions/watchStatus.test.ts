import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCurrentUserId, upsert, deleteMany, findUnique, findMany, count } = vi.hoisted(() => ({
  mockCurrentUserId: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/db", () => ({
  default: { watchStatus: { upsert, deleteMany, findUnique, findMany, count } },
}));

import {
  getWatchedKeys,
  getWatchStatus,
  getWatchStatusCounts,
  getWatchStatusPage,
  setWatchStatus,
} from "@/lib/actions/watchStatus";

const media = { mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" } as const;
const key = { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 969681 } };

function expectDbUntouched() {
  for (const fn of [upsert, deleteMany, findUnique, findMany, count]) expect(fn).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCurrentUserId.mockResolvedValue("user1");
});

describe("setWatchStatus", () => {
  it("returns { error: unauthenticated } with no session, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await setWatchStatus({ ...media, status: "watchlist" })).toEqual({ error: "unauthenticated" });
    expectDbUntouched();
  });

  it("upserts WATCHLIST on the composite key and returns { status: 'watchlist' }", async () => {
    expect(await setWatchStatus({ ...media, status: "watchlist" })).toEqual({ status: "watchlist" });
    expect(upsert).toHaveBeenCalledWith({
      where: key,
      create: { userId: "user1", ...media, status: "WATCHLIST" },
      update: { status: "WATCHLIST", title: "T", posterPath: "/p.jpg" },
    });
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it("upserts WATCHED for status 'watched'", async () => {
    expect(await setWatchStatus({ ...media, status: "watched" })).toEqual({ status: "watched" });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { status: "WATCHED", title: "T", posterPath: "/p.jpg" } }),
    );
  });

  it("deletes the row for status null and returns { status: null }", async () => {
    expect(await setWatchStatus({ ...media, status: null })).toEqual({ status: null });
    expect(deleteMany).toHaveBeenCalledWith({
      where: { userId: "user1", mediaType: "movie", tmdbId: 969681 },
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("rejects an invalid tmdbId", async () => {
    await expect(setWatchStatus({ ...media, tmdbId: -1, status: "watched" })).rejects.toThrow();
    expectDbUntouched();
  });

  it("rejects an empty title", async () => {
    await expect(setWatchStatus({ ...media, title: "", status: "watched" })).rejects.toThrow();
    expectDbUntouched();
  });

  it.each([
    ["a 301-character title", { title: "x".repeat(301) }],
    ["a non-TMDB poster URL", { posterPath: "https://example.com/a.jpg" }],
    ["a path with a slash inside", { posterPath: "/a/b.jpg" }],
  ])("rejects %s, even signed out, without touching the db", async (_name, bad) => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(setWatchStatus({ ...media, ...bad, status: "watched" })).rejects.toThrow();
    expectDbUntouched();
  });

  it("rejects an unknown status", async () => {
    await expect(setWatchStatus({ ...media, status: "rated" as never })).rejects.toThrow();
    expectDbUntouched();
  });
});

describe("getWatchStatus", () => {
  it("returns null when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getWatchStatus("movie", 969681)).toBeNull();
    expectDbUntouched();
  });

  it("throws on bad input even when signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(getWatchStatus("movie", -1)).rejects.toThrow();
    await expect(getWatchStatus("person" as never, 1)).rejects.toThrow();
  });

  it("returns null when no row exists", async () => {
    findUnique.mockResolvedValue(null);
    expect(await getWatchStatus("movie", 969681)).toBeNull();
  });

  it("maps WATCHED to 'watched' and WATCHLIST to 'watchlist'", async () => {
    findUnique.mockResolvedValueOnce({ status: "WATCHED" });
    expect(await getWatchStatus("movie", 969681)).toBe("watched");
    findUnique.mockResolvedValueOnce({ status: "WATCHLIST" });
    expect(await getWatchStatus("movie", 969681)).toBe("watchlist");
    expect(findUnique).toHaveBeenCalledWith({ where: key, select: { status: true } });
  });
});

describe("getWatchStatusPage", () => {
  it("returns { items: [], total: 0, pageSize: 20 } when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getWatchStatusPage("watched", 1)).toEqual({ items: [], total: 0, pageSize: 20 });
    expectDbUntouched();
  });

  it("returns page 2 newest first", async () => {
    const rows = [{ id: "a" }, { id: "b" }];
    findMany.mockResolvedValue(rows);
    count.mockResolvedValue(45);
    expect(await getWatchStatusPage("watched", 2)).toEqual({ items: rows, total: 45, pageSize: 20 });
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: "user1", status: "WATCHED" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: 20,
      take: 20,
    });
  });

  it("falls back to page 1 for a non-positive or fractional page", async () => {
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(0);
    for (const page of [0, -3, 1.5, NaN]) {
      await getWatchStatusPage("watchlist", page);
      expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ skip: 0, take: 20 }));
    }
  });

  it("rejects an unknown status", async () => {
    await expect(getWatchStatusPage("rated" as never, 1)).rejects.toThrow();
    expectDbUntouched();
  });
});

describe("getWatchStatusCounts", () => {
  it("returns zeros when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getWatchStatusCounts()).toEqual({ watchlist: 0, watched: 0 });
    expectDbUntouched();
  });

  it("counts each status for the user", async () => {
    count.mockImplementation(async ({ where }) => (where.status === "WATCHLIST" ? 12 : 48));
    expect(await getWatchStatusCounts()).toEqual({ watchlist: 12, watched: 48 });
    expect(count).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHLIST" } });
    expect(count).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHED" } });
  });
});

describe("getWatchedKeys", () => {
  it("returns [] when signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getWatchedKeys()).toEqual([]);
    expectDbUntouched();
  });

  it("maps watched rows to mediaType:tmdbId strings", async () => {
    findMany.mockResolvedValue([
      { mediaType: "movie", tmdbId: 969681 },
      { mediaType: "tv", tmdbId: 51025 },
    ]);
    expect(await getWatchedKeys()).toEqual(["movie:969681", "tv:51025"]);
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: "user1", status: "WATCHED" },
      select: { mediaType: true, tmdbId: true },
    });
  });
});
