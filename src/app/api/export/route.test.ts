// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCurrentUserId, mockAllowExport, db } = vi.hoisted(() => ({
  mockCurrentUserId: vi.fn(),
  mockAllowExport: vi.fn(),
  db: {
    user: { findUnique: vi.fn() },
    rating: { findMany: vi.fn() },
    watchStatus: { findMany: vi.fn() },
    favorite: { findMany: vi.fn() },
    customList: { findMany: vi.fn() },
    episodeWatch: { findMany: vi.fn() },
    recentView: { findMany: vi.fn() },
    personFollow: { findMany: vi.fn() },
    titleNote: { findMany: vi.fn() },
    calendarFeed: { findUnique: vi.fn() },
    publicProfile: { findUnique: vi.fn() },
    userPreferences: { findUnique: vi.fn() },
  },
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/authTokens", () => ({ allowExport: mockAllowExport }));
vi.mock("@/lib/db", () => ({ default: db }));

import { GET } from "@/app/api/export/route";

const req = (site?: string) =>
  new Request("http://localhost/api/export", { headers: site === undefined ? {} : { "sec-fetch-site": site } });
const at = (iso: string) => new Date(iso);
const reads = () => [db.user.findUnique, ...Object.values(db).flatMap((model) => ("findMany" in model ? [model.findMany] : []))];
const SECRET_TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const FEED_TOKEN = "zYx-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const PROFILE_TOKEN = "PrO-_0123456789abcdefghijklmnopqrstuvwxyzAB";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at("2026-12-05T23:30:00.000Z"));
  mockCurrentUserId.mockResolvedValue("user1");
  mockAllowExport.mockResolvedValue(true);
  db.user.findUnique.mockResolvedValue({ name: "Sam", email: "sam@example.com", createdAt: at("2026-03-01T10:00:00.000Z"), watchRegion: null, watchProviderIds: [] });
  for (const read of reads().slice(1)) read.mockResolvedValue([]);
  db.calendarFeed.findUnique.mockResolvedValue(null);
  db.publicProfile.findUnique.mockResolvedValue(null);
  db.userPreferences.findUnique.mockResolvedValue(null);
});
afterEach(() => vi.useRealTimers());

describe("GET /api/export: refusals", () => {
  it("answers 401 JSON when signed out, uncacheable, not a download, with no throttle or database read", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    const response = await GET(req());
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthenticated" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Disposition")).toBeNull();
    expect(mockAllowExport).not.toHaveBeenCalled();
    for (const read of reads()) expect(read).not.toHaveBeenCalled();
  });

  it.each(["cross-site", "same-site"])("answers 403 for a %s request, before the session, the throttle or any read", async (site) => {
    const response = await GET(req(site));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mockCurrentUserId).not.toHaveBeenCalled();
    expect(mockAllowExport).not.toHaveBeenCalled();
    for (const read of reads()) expect(read).not.toHaveBeenCalled();
  });

  it.each(["same-origin", "none", undefined])("serves the file when Sec-Fetch-Site is %s", async (site) => {
    const response = await GET(req(site));
    expect(response.status).toBe(200);
    expect(mockAllowExport).toHaveBeenCalledWith("user1");
  });

  it("answers 429 when throttled, before reading the library", async () => {
    mockAllowExport.mockResolvedValue(false);
    const response = await GET(req());
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "rateLimited" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mockAllowExport).toHaveBeenCalledWith("user1");
    for (const read of reads()) expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ["a library read", () => db.rating.findMany.mockRejectedValue(new Error("connection reset"))],
    ["the throttle", () => mockAllowExport.mockRejectedValue(new Error("connection reset"))],
    ["the session lookup", () => mockCurrentUserId.mockRejectedValue(new Error("connection reset"))],
  ])("answers a clean 500 JSON, never a partial file, when %s fails", async (_what, fail) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fail();
    const response = await GET(req());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Disposition")).toBeNull();
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});

describe("GET /api/export: the file", () => {
  it("is a private, uncacheable JSON attachment named with the UTC date", async () => {
    const response = await GET(req());
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="watch-wave-2026-12-05.json"');
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.body).toBeInstanceOf(ReadableStream);
  });

  it("has the format, version 1 and every section for an empty library", async () => {
    expect(await (await GET(req())).json()).toEqual({
      format: "watch-wave-library",
      version: 1,
      exportedAt: "2026-12-05T23:30:00.000Z",
      account: { name: "Sam", email: "sam@example.com", createdAt: "2026-03-01T10:00:00.000Z", watchRegion: null, watchProviderIds: [], calendarFeed: false, publicProfile: false },
      preferences: null,
      ratings: [],
      watchlist: [],
      watched: [],
      favorites: [],
      lists: [],
      notes: [],
      following: [],
      episodes: [],
      recentlyViewed: [],
    });
  });

  // The rows below carry the internal columns a careless select would return; none may reach the file.
  const internal = { id: "row_1", userId: "user1" };
  const libraryRows = () => {
    // The route selects only userId; a token here stands for anything a wider select would leak.
    db.calendarFeed.findUnique.mockResolvedValue({ userId: "user1", token: FEED_TOKEN });
    db.publicProfile.findUnique.mockResolvedValue({ userId: "user1", token: PROFILE_TOKEN });
    db.user.findUnique.mockResolvedValue({
      ...internal, name: "Sam", email: "sam@example.com", hashedPassword: "$2b$10$hash", createdAt: at("2026-03-01T10:00:00.000Z"),
      watchRegion: "DE", watchProviderIds: [8, 337], calendarFeed: false,
    });
    db.personFollow.findMany.mockResolvedValue([
      { ...internal, personId: 138, name: "Quentin Tarantino", profilePath: "/qt.jpg", knownForDepartment: "Directing", createdAt: at("2026-06-01T00:00:00.000Z") },
    ]);
    db.titleNote.findMany.mockResolvedValue([
      { ...internal, mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", body: "Sam said:\nwatch it", createdAt: at("2026-07-01T00:00:00.000Z"), updatedAt: at("2026-07-02T00:00:00.000Z") },
    ]);
    db.rating.findMany.mockResolvedValue([
      { ...internal, mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", value: 8, updatedAt: at("2019-05-01T12:00:00.000Z") },
    ]);
    db.watchStatus.findMany.mockImplementation(async ({ where }: { where: { status: string } }) =>
      where.status === "WATCHED"
        ? [{ ...internal, mediaType: "tv", tmdbId: 1438, title: "The Wire", posterPath: null, status: "WATCHED", updatedAt: at("2020-01-02T12:00:00.000Z") }]
        : [{ ...internal, mediaType: "movie", tmdbId: 129, title: "Spirited Away", posterPath: "/sa.jpg", status: "WATCHLIST", updatedAt: at("2021-02-03T12:00:00.000Z") }],
    );
    db.favorite.findMany.mockResolvedValue([
      { ...internal, mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", createdAt: at("2022-03-04T05:06:07.000Z") },
    ]);
    db.customList.findMany.mockResolvedValue([
      {
        ...internal, name: "Heist night", nameKey: "heist night", shareToken: SECRET_TOKEN,
        createdAt: at("2026-01-01T00:00:00.000Z"), updatedAt: at("2026-02-01T00:00:00.000Z"),
        items: [{ id: "item_1", listId: "row_1", mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", addedAt: at("2026-01-15T00:00:00.000Z") }],
      },
      { ...internal, name: "Later", nameKey: "later", shareToken: null, createdAt: at("2025-01-01T00:00:00.000Z"), updatedAt: at("2025-01-01T00:00:00.000Z"), items: [] },
    ]);
    db.episodeWatch.findMany.mockResolvedValue([
      { ...internal, showId: 1438, seasonNumber: 1, episodeNumber: 1, watchedAt: at("2020-01-01T20:00:00.000Z") },
    ]);
    db.recentView.findMany.mockResolvedValue([
      { ...internal, mediaType: "movie", tmdbId: 949, summary: { id: 949, title: "Heat", overview: "…" }, viewedAt: at("2026-12-04T00:00:00.000Z") },
      { ...internal, mediaType: "tv", tmdbId: 1, summary: "corrupt", viewedAt: at("2026-12-03T00:00:00.000Z") },
    ]);
  };

  it("exports the saved preferences by name, without the user id or the row's timestamp", async () => {
    db.userPreferences.findUnique.mockResolvedValue({
      userId: "user1", language: "ar", startPage: "upcoming", movieGenreIds: [18, 28], tvGenreIds: [35], hideSpoilers: true,
      emailNewEpisodes: true,
      updatedAt: at("2026-12-01T00:00:00.000Z"),
    });
    const file = await (await GET(req())).json();
    expect(file.preferences).toEqual({
      language: "ar", startPage: "upcoming", movieGenreIds: [18, 28], tvGenreIds: [35], hideSpoilers: true,
      emailNewEpisodes: true,
    });
    expect(db.userPreferences.findUnique).toHaveBeenCalledWith({
      where: { userId: "user1" },
      select: {
        language: true, startPage: true, movieGenreIds: true, tvGenreIds: true, hideSpoilers: true, emailNewEpisodes: true,
      },
    });
  });

  it("maps every section to the documented fields", async () => {
    libraryRows();
    const file = await (await GET(req())).json();
    expect(file.account).toEqual({
      name: "Sam", email: "sam@example.com", createdAt: "2026-03-01T10:00:00.000Z", watchRegion: "DE", watchProviderIds: [8, 337],
      calendarFeed: true,
      publicProfile: true,
    });
    expect(file.following).toEqual([
      { personId: 138, name: "Quentin Tarantino", profilePath: "/qt.jpg", knownForDepartment: "Directing", followedAt: "2026-06-01T00:00:00.000Z" },
    ]);
    expect(file.notes).toEqual([
      { mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", note: "Sam said:\nwatch it", createdAt: "2026-07-01T00:00:00.000Z", updatedAt: "2026-07-02T00:00:00.000Z" },
    ]);
    expect(file.ratings).toEqual([
      { mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", rating: 8, ratedAt: "2019-05-01T12:00:00.000Z" },
    ]);
    expect(file.watchlist).toEqual([
      { mediaType: "movie", tmdbId: 129, title: "Spirited Away", posterPath: "/sa.jpg", addedAt: "2021-02-03T12:00:00.000Z" },
    ]);
    expect(file.watched).toEqual([
      { mediaType: "tv", tmdbId: 1438, title: "The Wire", posterPath: null, watchedAt: "2020-01-02T12:00:00.000Z" },
    ]);
    expect(file.favorites).toEqual([
      { mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", addedAt: "2022-03-04T05:06:07.000Z" },
    ]);
    expect(file.lists).toEqual([
      {
        name: "Heist night", shared: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z",
        items: [{ mediaType: "movie", tmdbId: 949, title: "Heat", posterPath: "/heat.jpg", addedAt: "2026-01-15T00:00:00.000Z" }],
      },
      { name: "Later", shared: false, createdAt: "2025-01-01T00:00:00.000Z", updatedAt: "2025-01-01T00:00:00.000Z", items: [] },
    ]);
    expect(file.episodes).toEqual([{ showId: 1438, seasonNumber: 1, episodeNumber: 1, watchedAt: "2020-01-01T20:00:00.000Z" }]);
    expect(file.recentlyViewed).toEqual([
      { mediaType: "movie", tmdbId: 949, title: "Heat", viewedAt: "2026-12-04T00:00:00.000Z" },
      { mediaType: "tv", tmdbId: 1, title: null, viewedAt: "2026-12-03T00:00:00.000Z" },
    ]);
  });

  it("never carries an internal id, the user id, a name key, a share token or a password hash", async () => {
    libraryRows();
    const text = await (await GET(req())).text();
    expect(text).not.toContain(SECRET_TOKEN);
    expect(text).not.toContain(FEED_TOKEN);
    expect(text).not.toContain(PROFILE_TOKEN);
    expect(db.publicProfile.findUnique).toHaveBeenCalledWith({ where: { userId: "user1" }, select: { userId: true } });
    expect(db.calendarFeed.findUnique).toHaveBeenCalledWith({ where: { userId: "user1" }, select: { userId: true } });
    expect(text).not.toContain("$2b$");
    const keys = new Set<string>();
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") {
        for (const [key, child] of Object.entries(value)) {
          keys.add(key);
          walk(child);
        }
      }
    };
    walk(JSON.parse(text));
    for (const key of ["id", "userId", "listId", "nameKey", "shareToken", "hashedPassword", "summary"]) {
      expect(keys.has(key), key).toBe(false);
    }
  });

  it("reads only the signed-in user's rows, each section newest first", async () => {
    await GET(req());
    expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "user1" } }));
    for (const model of [db.rating, db.favorite, db.customList, db.episodeWatch, db.recentView, db.watchStatus, db.personFollow, db.titleNote]) {
      for (const [args] of model.findMany.mock.calls) expect(args.where.userId).toBe("user1");
    }
    expect(db.watchStatus.findMany.mock.calls.map(([args]) => args.where)).toEqual([
      { userId: "user1", status: "WATCHLIST" },
      { userId: "user1", status: "WATCHED" },
    ]);
    expect(db.rating.findMany.mock.calls[0][0].orderBy[0]).toEqual({ updatedAt: "desc" });
    expect(db.titleNote.findMany.mock.calls[0][0].orderBy[0]).toEqual({ updatedAt: "desc" });
    expect(db.favorite.findMany.mock.calls[0][0].orderBy[0]).toEqual({ createdAt: "desc" });
    expect(db.customList.findMany.mock.calls[0][0].orderBy[0]).toEqual({ updatedAt: "desc" });
    expect(db.customList.findMany.mock.calls[0][0].select.items.orderBy[0]).toEqual({ addedAt: "desc" });
    expect(db.episodeWatch.findMany.mock.calls[0][0].orderBy).toEqual([{ showId: "asc" }, { seasonNumber: "asc" }, { episodeNumber: "asc" }]);
    expect(db.personFollow.findMany.mock.calls[0][0].orderBy[0]).toEqual({ createdAt: "desc" });
    expect(db.recentView.findMany.mock.calls[0][0]).toMatchObject({ orderBy: { viewedAt: "desc" }, take: 12 });
  });
});

describe("which tables the export covers", () => {
  // Per-user tables left out on purpose. A new table with a userId goes in the route's SECTIONS or here.
  const NOT_EXPORTED = [
    "Account", // auth
    "Session", // auth
    "AuthToken", // auth
    "EpisodeNotice", // the new-episode email job's record of what it sent: bookkeeping, not the user's data
  ];

  it("every table with a userId is read by the route or listed as left out", async () => {
    const { readFileSync } = await import("node:fs");
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const route = readFileSync("src/app/api/export/route.ts", "utf8");
    const perUser = Array.from(schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm))
      .filter(([, , body]) => /^\s+userId\s/m.test(body))
      .map(([, name]) => name);
    expect(perUser).toContain("EpisodeNotice");
    const read = (model: string) => route.includes(`db.${model[0].toLowerCase()}${model.slice(1)}.`);
    expect(perUser.filter((model) => !read(model) && !NOT_EXPORTED.includes(model))).toEqual([]);
    // And the list holds nothing the route does read, or that no longer exists.
    expect(NOT_EXPORTED.filter((model) => read(model) || !perUser.includes(model))).toEqual([]);
  });
});
