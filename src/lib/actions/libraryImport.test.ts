import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCurrentUserId, mockAllowImportBatch, mockFind, mockFindTmdb, mockSearch, db } = vi.hoisted(() => ({
  mockCurrentUserId: vi.fn(),
  mockAllowImportBatch: vi.fn(),
  mockFind: vi.fn(),
  mockFindTmdb: vi.fn(),
  mockSearch: vi.fn(),
  db: {
    rating: { findMany: vi.fn(), createMany: vi.fn() },
    watchStatus: { findMany: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/authTokens", () => ({ allowImportBatch: mockAllowImportBatch }));
vi.mock("@/lib/db", () => ({ default: db }));
vi.mock("@/lib/tmdb/externalIds", () => ({ findByImdbId: mockFind, findByTmdbId: mockFindTmdb }));
vi.mock("@/lib/tmdb/search", () => ({ searchMovies: mockSearch }));

import { importRows } from "@/lib/actions/libraryImport";
import { TmdbError } from "@/lib/tmdb/client";
import type { ImportCandidate } from "@/lib/types";

const heat: ImportCandidate = {
  mediaType: "movie", tmdbId: 949, title: "Heat", originalTitle: "Heat", posterPath: "/heat.jpg", year: 1995, voteCount: 8971,
};
const wire: ImportCandidate = {
  mediaType: "tv", tmdbId: 1438, title: "The Wire", originalTitle: "The Wire", posterPath: "/wire.jpg", year: 2002, voteCount: 2941,
};
const found = (over: Partial<{ movies: ImportCandidate[]; tv: ImportCandidate[]; episode: boolean }>) => ({
  movies: [], tv: [], episode: false, ...over,
});
const noon = (day: string) => new Date(`${day}T12:00:00.000Z`);

beforeEach(() => {
  vi.clearAllMocks();
  mockCurrentUserId.mockResolvedValue("user1");
  mockAllowImportBatch.mockResolvedValue(true);
  db.rating.findMany.mockResolvedValue([]);
  db.watchStatus.findMany.mockResolvedValue([]);
  db.rating.createMany.mockReturnValue("rating-create");
  db.watchStatus.createMany.mockReturnValue("status-create");
  db.watchStatus.deleteMany.mockReturnValue("status-delete");
  db.$transaction.mockResolvedValue([]);
  mockFind.mockImplementation(async (id: string) =>
    id === "tt0113277" ? found({ movies: [heat] }) : id === "tt0306414" ? found({ tv: [wire] }) : found({}),
  );
  mockSearch.mockResolvedValue([]);
  mockFindTmdb.mockImplementation(async (mediaType: string, id: number) => {
    if (mediaType === "movie" && id === 949) return heat;
    if (mediaType === "tv" && id === 1438) return wire;
    throw new TmdbError(404, `https://api.themoviedb.org/3/${mediaType}/${id}`);
  });
});

const untouched = () => {
  for (const fn of [mockFind, mockFindTmdb, mockSearch, db.rating.findMany, db.watchStatus.findMany, db.$transaction]) expect(fn).not.toHaveBeenCalled();
};

describe("importRows: validation comes first", () => {
  const imdb = { row: 2, imdbId: "tt0113277", rating: 8 };
  it.each([
    ["no rows", { target: "ratings", rows: [] }],
    ["101 rows", { target: "watched", rows: Array.from({ length: 101 }, (_, i) => ({ row: i + 2, imdbId: "tt0113277" })) }],
    ["a malformed IMDb id", { target: "watched", rows: [{ row: 2, imdbId: "nm0000123" }] }],
    ["an IMDb id with a path in it", { target: "watched", rows: [{ row: 2, imdbId: "tt0113277/../x" }] }],
    ["a ratings row without a rating", { target: "ratings", rows: [{ row: 2, imdbId: "tt0113277" }] }],
    ["a rating of 11", { target: "ratings", rows: [{ ...imdb, rating: 11 }] }],
    ["a rating of 7.5", { target: "ratings", rows: [{ ...imdb, rating: 7.5 }] }],
    ["a re-saved date", { target: "ratings", rows: [{ ...imdb, date: "5/1/2019" }] }],
    ["an unknown target", { target: "favorites", rows: [{ row: 2, imdbId: "tt0113277" }] }],
    ["row 1 (the header)", { target: "watched", rows: [{ row: 1, imdbId: "tt0113277" }] }],
    ["a row past 10,001", { target: "watched", rows: [{ row: 10_002, imdbId: "tt0113277" }] }],
    ["an empty name", { target: "watched", rows: [{ row: 2, name: "   " }] }],
    ["a 301-character name", { target: "watched", rows: [{ row: 2, name: "x".repeat(301) }] }],
    ["a year of 1500", { target: "watched", rows: [{ row: 2, name: "Heat", year: 1500 }] }],
    ["a row that is neither", { target: "watched", rows: [{ row: 2 }] }],
    ["a TMDB id without its media type", { target: "watched", rows: [{ row: 2, tmdbId: 949 }] }],
    ["a TMDB id with an unknown media type", { target: "watched", rows: [{ row: 2, tmdbId: 949, mediaType: "person" }] }],
    ["a TMDB id of 0", { target: "watched", rows: [{ row: 2, tmdbId: 0, mediaType: "movie" }] }],
    ["a negative TMDB id", { target: "watched", rows: [{ row: 2, tmdbId: -949, mediaType: "movie" }] }],
    ["a fractional TMDB id", { target: "watched", rows: [{ row: 2, tmdbId: 9.5, mediaType: "movie" }] }],
    ["a TMDB id that is a path", { target: "watched", rows: [{ row: 2, tmdbId: "949/../x", mediaType: "movie" }] }],
    ["an absurdly large TMDB id", { target: "watched", rows: [{ row: 2, tmdbId: 1e12, mediaType: "movie" }] }],
  ])("refuses %s before reading the session", async (_what, input) => {
    await expect(importRows(input as never)).rejects.toThrow();
    expect(mockCurrentUserId).not.toHaveBeenCalled();
    expect(mockAllowImportBatch).not.toHaveBeenCalled();
    untouched();
  });
});

describe("importRows: session and throttle", () => {
  const input = { target: "watched" as const, rows: [{ row: 2, imdbId: "tt0113277" }] };

  it("answers unauthenticated when signed out, with no throttle, TMDB or database call", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await importRows(input)).toEqual({ error: "unauthenticated" });
    expect(mockAllowImportBatch).not.toHaveBeenCalled();
    untouched();
  });

  it("answers rateLimited when throttled, before any TMDB or database work", async () => {
    mockAllowImportBatch.mockResolvedValue(false);
    expect(await importRows(input)).toEqual({ error: "rateLimited" });
    expect(mockAllowImportBatch).toHaveBeenCalledWith("user1");
    untouched();
  });

  it("throws when the throttle cannot be checked (fails closed)", async () => {
    mockAllowImportBatch.mockRejectedValue(new Error("db down"));
    await expect(importRows(input)).rejects.toThrow("db down");
    untouched();
  });
});

describe("importRows: matching", () => {
  it("looks each IMDb id up once per batch and lets each row's TV hint pick", async () => {
    mockFind.mockResolvedValue(found({ movies: [heat], tv: [wire] }));
    const out = await importRows({
      target: "watched",
      rows: [{ row: 2, imdbId: "tt0000001" }, { row: 3, imdbId: "tt0000001", tv: true }],
    });
    expect(mockFind).toHaveBeenCalledTimes(1);
    expect(out).toEqual({ results: [{ row: 2, status: "added" }, { row: 3, status: "added" }] });
    const created = db.watchStatus.createMany.mock.calls[0][0].data;
    expect(created.map((r: { mediaType: string }) => r.mediaType)).toEqual(["movie", "tv"]);
  });

  it("reports an episode id, an unknown id, and a TMDB failure apart; only the failure is retryable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockFind.mockImplementation(async (id: string) => {
      if (id === "tt0749451") return found({ episode: true });
      if (id === "tt0000404") return found({});
      if (id === "tt0000500") throw new TmdbError(500, "https://api.themoviedb.org/3/find/tt0000500?query=Secret+Name");
      return found({ movies: [heat] });
    });
    const out = await importRows({
      target: "watched",
      rows: [
        { row: 2, imdbId: "tt0749451" },
        { row: 3, imdbId: "tt0000404" },
        { row: 4, imdbId: "tt0000500" },
        { row: 5, imdbId: "tt0113277" },
      ],
    });
    expect(out).toEqual({
      results: [
        { row: 2, status: "episode" },
        { row: 3, status: "notFound" },
        { row: 4, status: "failed" },
        { row: 5, status: "added" },
      ],
    });
    expect(db.watchStatus.createMany).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0].join(" ")).toContain("1 of 4");
    expect(warn.mock.calls[0].join(" ")).toContain("500");
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/Secret|query=/);
    warn.mockRestore();
  });

  it("matches a Letterboxd row from the year search, without a second search", async () => {
    mockSearch.mockResolvedValue([heat]);
    const out = await importRows({ target: "watched", rows: [{ row: 2, name: "Heat", year: 1995 }] });
    expect(out).toEqual({ results: [{ row: 2, status: "added" }] });
    expect(mockSearch).toHaveBeenCalledTimes(1);
    expect(mockSearch).toHaveBeenCalledWith("Heat", 1995);
  });

  it("falls back to one search without the year when the year search has no exact title", async () => {
    const crash = { ...heat, tmdbId: 1640, title: "Crash", originalTitle: "Crash", year: 2005 };
    mockSearch.mockImplementation(async (_q: string, year?: number) => (year ? [] : [crash]));
    const out = await importRows({ target: "watched", rows: [{ row: 2, name: "Crash", year: 2004 }] });
    expect(mockSearch.mock.calls).toEqual([["Crash", 2004], ["Crash"]]);
    expect(out).toEqual({ results: [{ row: 2, status: "added" }] });
  });

  it("stops at an ambiguous year search and never guesses", async () => {
    mockSearch.mockResolvedValue([heat, { ...heat, tmdbId: 2, voteCount: 2000 }]);
    const out = await importRows({ target: "watched", rows: [{ row: 2, name: "Heat", year: 1995 }] });
    expect(out).toEqual({ results: [{ row: 2, status: "ambiguous" }] });
    expect(mockSearch).toHaveBeenCalledTimes(1);
    untouchedWrites();
  });

  it("searches only without a year when the file has none, and reports no match as notFound", async () => {
    const out = await importRows({ target: "watchlist", rows: [{ row: 2, name: "Nonexistent Film" }] });
    expect(mockSearch.mock.calls).toEqual([["Nonexistent Film"]]);
    expect(out).toEqual({ results: [{ row: 2, status: "notFound" }] });
    expect(db.watchStatus.findMany).not.toHaveBeenCalled();
    untouchedWrites();
  });

  it("runs at most four lookups at a time", async () => {
    let inFlight = 0;
    let peak = 0;
    mockFind.mockImplementation(async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      return found({ movies: [heat] });
    });
    await importRows({ target: "watched", rows: Array.from({ length: 12 }, (_, i) => ({ row: i + 2, imdbId: `tt100000${i}` })) });
    expect(peak).toBe(4);
  });
});

function untouchedWrites() {
  expect(db.$transaction).not.toHaveBeenCalled();
  expect(db.rating.createMany).not.toHaveBeenCalled();
  expect(db.watchStatus.createMany).not.toHaveBeenCalled();
}

describe("importRows: writes", () => {
  it("scopes every read and write to the session's user", async () => {
    await importRows({ target: "ratings", rows: [{ row: 2, imdbId: "tt0113277", rating: 8 }, { row: 3, imdbId: "tt0306414", rating: 9 }] });
    const where = {
      userId: "user1",
      OR: [{ mediaType: "movie", tmdbId: { in: [949] } }, { mediaType: "tv", tmdbId: { in: [1438] } }],
    };
    expect(db.rating.findMany).toHaveBeenCalledWith({ where, select: { mediaType: true, tmdbId: true, value: true } });
    expect(db.watchStatus.findMany).toHaveBeenCalledWith({ where, select: { mediaType: true, tmdbId: true, status: true } });
    for (const call of [...db.rating.createMany.mock.calls, ...db.watchStatus.createMany.mock.calls]) {
      expect(call[0].data.every((row: { userId: string }) => row.userId === "user1")).toBe(true);
    }
  });

  it("stores TMDB's title and poster, never the file's name, and a non-TMDB poster as null", async () => {
    mockSearch.mockResolvedValue([{ ...heat, posterPath: "https://evil.example/x.jpg" }]);
    await importRows({ target: "watchlist", rows: [{ row: 2, name: "heat", year: 1995 }] });
    expect(db.watchStatus.createMany).toHaveBeenCalledWith({
      data: [{ userId: "user1", mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: null, status: "WATCHLIST", updatedAt: expect.any(Date) }],
      skipDuplicates: true,
    });
  });

  it("falls back to the original title when TMDB has no English one", async () => {
    mockFind.mockResolvedValue(found({ movies: [{ ...heat, title: "", originalTitle: "Ronin" }] }));
    await importRows({ target: "watchlist", rows: [{ row: 2, imdbId: "tt0122690" }] });
    expect(db.watchStatus.createMany.mock.calls[0][0].data[0].title).toBe("Ronin");
  });

  it("creates ratings and Watched rows with skipDuplicates, dated 12:00 UTC on the file's day", async () => {
    const out = await importRows({ target: "ratings", rows: [{ row: 2, imdbId: "tt0113277", rating: 8, date: "2019-05-01" }] });
    expect(out).toEqual({ results: [{ row: 2, status: "added" }] });
    expect(db.rating.createMany).toHaveBeenCalledWith({
      data: [{ userId: "user1", mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", value: 8, updatedAt: noon("2019-05-01") }],
      skipDuplicates: true,
    });
    expect(db.watchStatus.createMany).toHaveBeenCalledWith({
      data: [{ userId: "user1", mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", status: "WATCHED", updatedAt: noon("2019-05-01") }],
      skipDuplicates: true,
    });
    expect(db.watchStatus.deleteMany).not.toHaveBeenCalled();
    expect(db.$transaction).toHaveBeenCalledWith(["rating-create", "status-create"]);
  });

  it("uses the import time for a row with no usable date", async () => {
    const before = Date.now();
    await importRows({ target: "watched", rows: [{ row: 2, imdbId: "tt0113277", date: "1985-01-01" }] });
    const updatedAt = db.watchStatus.createMany.mock.calls[0][0].data[0].updatedAt.getTime();
    expect(updatedAt).toBeGreaterThanOrEqual(before);
  });

  it("keeps an existing rating and reports it, and upgrades its Watchlist row to Watched", async () => {
    db.rating.findMany.mockResolvedValue([{ mediaType: "movie", tmdbId: 949, value: 6 }]);
    db.watchStatus.findMany.mockResolvedValue([{ mediaType: "movie", tmdbId: 949, status: "WATCHLIST" }]);
    const out = await importRows({ target: "ratings", rows: [{ row: 2, imdbId: "tt0113277", rating: 8, date: "2019-05-01" }] });
    expect(out).toEqual({ results: [{ row: 2, status: "kept", yours: 6 }] });
    expect(db.rating.createMany).not.toHaveBeenCalled();
    expect(db.watchStatus.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: "user1",
        status: "WATCHLIST",
        OR: [{ mediaType: "movie", tmdbId: { in: [949] } }, { mediaType: "tv", tmdbId: { in: [] } }],
      },
    });
    expect(db.watchStatus.createMany.mock.calls[0][0].data[0]).toMatchObject({ status: "WATCHED", updatedAt: noon("2019-05-01") });
    expect(db.$transaction).toHaveBeenCalledWith(["status-delete", "status-create"]);
  });

  it("reads no ratings for a watched or watchlist import", async () => {
    await importRows({ target: "watched", rows: [{ row: 2, imdbId: "tt0113277" }] });
    expect(db.rating.findMany).not.toHaveBeenCalled();
  });

  it("writes nothing when everything is already here", async () => {
    db.watchStatus.findMany.mockResolvedValue([{ mediaType: "movie", tmdbId: 949, status: "WATCHED" }]);
    expect(await importRows({ target: "watchlist", rows: [{ row: 2, imdbId: "tt0113277" }] })).toEqual({
      results: [{ row: 2, status: "already" }],
    });
    untouchedWrites();
  });

  it("throws when the transaction fails, so the page pauses and can re-send the batch", async () => {
    db.$transaction.mockRejectedValue(new Error("connection reset"));
    await expect(importRows({ target: "watched", rows: [{ row: 2, imdbId: "tt0113277" }] })).rejects.toThrow("connection reset");
  });

  it("answers per row and nothing else: no TMDB payloads, no database rows", async () => {
    const out = await importRows({ target: "watched", rows: [{ row: 2, imdbId: "tt0113277" }, { row: 7, imdbId: "tt0000404" }] });
    expect(out).toEqual({ results: [{ row: 2, status: "added" }, { row: 7, status: "notFound" }] });
  });
});

describe("importRows: Trakt rows by TMDB id", () => {
  it("verifies each id on TMDB once and stores TMDB's own title and poster under the row's media type", async () => {
    const out = await importRows({
      target: "ratings",
      rows: [
        { row: 2, tmdbId: 949, mediaType: "movie", rating: 8, date: "2019-05-01" },
        { row: 3, tmdbId: 1438, mediaType: "tv", rating: 9 },
        { row: 4, tmdbId: 949, mediaType: "movie", rating: 8 },
      ],
    });
    expect(out).toEqual({ results: [{ row: 2, status: "added" }, { row: 3, status: "added" }, { row: 4, status: "already" }] });
    expect(mockFindTmdb.mock.calls).toEqual([["movie", 949], ["tv", 1438]]);
    expect(mockFind).not.toHaveBeenCalled();
    expect(mockSearch).not.toHaveBeenCalled();
    const [movieRow, tvRow] = db.rating.createMany.mock.calls[0][0].data;
    expect(movieRow).toMatchObject({
      userId: "user1", mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", value: 8, updatedAt: noon("2019-05-01"),
    });
    expect(tvRow).toMatchObject({ mediaType: "tv", tmdbId: 1438, title: "The Wire", posterPath: "/wire.jpg", value: 9 });
  });

  it("the same number is a different title per media type", async () => {
    const out = await importRows({
      target: "watchlist",
      rows: [{ row: 2, tmdbId: 949, mediaType: "movie" }, { row: 3, tmdbId: 949, mediaType: "tv" }],
    });
    expect(mockFindTmdb).toHaveBeenCalledTimes(2);
    expect(out).toEqual({ results: [{ row: 2, status: "added" }, { row: 3, status: "notFound" }] });
  });

  it("an id TMDB does not have is notFound, a title-less answer too; any other failure is failed and logged without the URL", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockFindTmdb.mockImplementation(async (_type: string, id: number) => {
      if (id === 404) throw new TmdbError(404, "https://api.themoviedb.org/3/movie/404");
      if (id === 500) throw new TmdbError(500, "https://api.themoviedb.org/3/movie/500");
      if (id === 7) return { ...heat, tmdbId: 7, title: "", originalTitle: "" };
      return heat;
    });
    const out = await importRows({
      target: "watched",
      rows: [404, 500, 7, 949].map((tmdbId, i) => ({ row: i + 2, tmdbId, mediaType: "movie" as const })),
    });
    expect(out).toEqual({
      results: [
        { row: 2, status: "notFound" },
        { row: 3, status: "failed" },
        { row: 4, status: "notFound" },
        { row: 5, status: "added" },
      ],
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toBe("import: 1 of 4 lookups failed (first: TMDB 500)");
    expect(db.watchStatus.createMany.mock.calls[0][0].data).toHaveLength(1);
    warn.mockRestore();
  });
});
