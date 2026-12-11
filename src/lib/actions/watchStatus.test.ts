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
  getSeenKeys,
  getWatchlistHead,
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

  it("stores a 301-character title sliced to 300 and still writes", async () => {
    await setWatchStatus({ ...media, title: "x".repeat(301), status: "watched" });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ title: "x".repeat(300) }),
      update: expect.objectContaining({ title: "x".repeat(300) }),
    }));
  });

  it.each([
    ["a non-TMDB poster URL", "https://example.com/a.jpg"],
    ["a path with a slash inside", "/a/b.jpg"],
  ])("stores %s as a null poster and still writes", async (_name, posterPath) => {
    await setWatchStatus({ ...media, posterPath, status: "watched" });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ posterPath: null }),
      update: expect.objectContaining({ posterPath: null }),
    }));
  });

  it("removes a status whose title and poster path are out of bounds", async () => {
    await expect(setWatchStatus({ ...media, title: "x".repeat(301), posterPath: "/a/b.jpg", status: null })).resolves.toEqual({ status: null });
    expect(deleteMany).toHaveBeenCalled();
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

describe("getWatchlistHead", () => {
  it("reads nothing signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getWatchlistHead(200)).toEqual([]);
    expectDbUntouched();
  });

  it("reads the user's newest Watchlist rows in the page order, honouring take", async () => {
    const rows = [{ id: "a" }, { id: "b" }];
    findMany.mockResolvedValue(rows);
    expect(await getWatchlistHead(2)).toBe(rows);
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: "user1", status: "WATCHLIST" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 2,
    });
  });

  it("never reads more than the scan cap, whatever a client asks for", async () => {
    findMany.mockResolvedValue([]);
    for (const take of [5000, 0, -1, 2.5, Number.NaN]) await getWatchlistHead(take);
    for (const call of findMany.mock.calls) expect(call[0].take).toBe(200);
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

describe("getSeenKeys", () => {
  it("returns empty lists when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getSeenKeys()).toEqual({ watched: [], watchlist: [] });
    expectDbUntouched();
  });

  it("reads keys only, newest first and capped, one query per status", async () => {
    findMany.mockImplementation(async ({ where }) =>
      where.status === "WATCHED" ? [{ mediaType: "movie", tmdbId: 603 }] : [{ mediaType: "tv", tmdbId: 1399 }],
    );
    expect(await getSeenKeys()).toEqual({ watched: ["movie:603"], watchlist: ["tv:1399"] });
    for (const status of ["WATCHED", "WATCHLIST"]) {
      expect(findMany).toHaveBeenCalledWith({
        where: { userId: "user1", status },
        orderBy: { updatedAt: "desc" },
        take: 10_000,
        select: { mediaType: true, tmdbId: true },
      });
    }
  });

  it("5,000 titles with 7-digit ids stay under 100 KB as sent", async () => {
    const rows = (mediaType: string, from: number) =>
      Array.from({ length: 2500 }, (_, i) => ({ mediaType, tmdbId: from + i }));
    findMany.mockImplementation(async ({ where }) =>
      where.status === "WATCHED" ? rows("movie", 1_000_000) : rows("tv", 2_000_000),
    );
    const sent = await getSeenKeys();
    expect(sent.watched.length + sent.watchlist.length).toBe(5000);
    expect(JSON.stringify(sent).length).toBeLessThan(100_000);
  });
});
