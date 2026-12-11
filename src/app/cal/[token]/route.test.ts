import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { feedFindUnique, groupBy, episodeFindMany, statusFindMany, favoriteFindMany, getDetailsSettled, mockUserId } = vi.hoisted(() => ({
  feedFindUnique: vi.fn(),
  groupBy: vi.fn(),
  episodeFindMany: vi.fn(),
  statusFindMany: vi.fn(),
  favoriteFindMany: vi.fn(),
  getDetailsSettled: vi.fn(),
  mockUserId: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  default: {
    calendarFeed: { findUnique: feedFindUnique },
    episodeWatch: { groupBy, findMany: episodeFindMany },
    watchStatus: { findMany: statusFindMany },
    favorite: { findMany: favoriteFindMany },
  },
}));
vi.mock("@/lib/tmdb/details", () => ({ getDetailsSettled }));
// The feed must never depend on who is signed in.
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockUserId }));

import { GET } from "./route";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const OWNER = "owner-cuid-1";
const get = (token: string) => GET(new Request(`http://localhost/cal/${token}`), { params: Promise.resolve({ token }) });
const dbCalls = () =>
  [feedFindUnique, groupBy, episodeFindMany, statusFindMany, favoriteFindMany].flatMap((f) => f.mock.calls);
const tv = (id: number, title: string, airDate: string) => ({
  row: { mediaType: "tv", tmdbId: id },
  media: {
    mediaType: "tv", id, title, posterPath: null, lastEpisode: null,
    nextEpisode: { seasonNumber: 1, episodeNumber: 2, name: "Next", airDate, stillPath: null },
  },
});
const expectSafeHeaders = (res: Response) => {
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  feedFindUnique.mockResolvedValue({ userId: OWNER });
  groupBy.mockResolvedValue([{ showId: 1, _max: { watchedAt: new Date("2026-12-01T00:00:00Z") } }]);
  statusFindMany.mockResolvedValue([{ tmdbId: 2, updatedAt: new Date("2026-12-02T00:00:00Z") }]);
  favoriteFindMany.mockResolvedValue([]);
  episodeFindMany.mockResolvedValue([]);
  getDetailsSettled.mockResolvedValue([tv(2, "Beta", "2026-12-20"), tv(1, "Alpha", "2026-12-15")]);
});

describe("GET /cal/[token]", () => {
  it.each(["x", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}!`, ""])(
    "answers an empty 404 for the malformed token %j without any query",
    async (token) => {
      const res = await get(token);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("");
      expectSafeHeaders(res);
      expect(dbCalls()).toHaveLength(0);
      expect(getDetailsSettled).not.toHaveBeenCalled();
    },
  );

  it("answers the same empty 404 for an unknown or revoked token, after one lookup and nothing else", async () => {
    feedFindUnique.mockResolvedValue(null);
    const res = await get(TOKEN);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
    expectSafeHeaders(res);
    expect(feedFindUnique).toHaveBeenCalledWith({ where: { token: TOKEN }, select: { userId: true } });
    expect(dbCalls()).toHaveLength(1);
    expect(getDetailsSettled).not.toHaveBeenCalled();
  });

  it("serves the owner's airings as text/calendar, every read scoped by the token's user", async () => {
    const res = await get(TOKEN);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expectSafeHeaders(res);
    const body = await res.text();
    expect(body.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(body).toContain("UID:tv-1-s1-e2@watch-wave");
    expect(body).toContain("UID:tv-2-s1-e2@watch-wave");
    expect(body).toContain("/series/1/season/1/episode/2");

    expect(groupBy.mock.calls[0][0].where).toEqual({ userId: OWNER });
    expect(groupBy.mock.calls[0][0].take).toBe(60);
    expect(statusFindMany.mock.calls[0][0].where).toEqual({ userId: OWNER, mediaType: "tv" });
    expect(favoriteFindMany.mock.calls[0][0].where).toEqual({ userId: OWNER, mediaType: "tv" });
    // Only the candidate episodes (each show's last and next airing), never the whole watch history.
    expect(episodeFindMany).toHaveBeenCalledTimes(1);
    expect(episodeFindMany.mock.calls[0][0]).toEqual({
      where: {
        userId: OWNER,
        OR: [
          { showId: 2, seasonNumber: 1, episodeNumber: 2 },
          { showId: 1, seasonNumber: 1, episodeNumber: 2 },
        ],
      },
      select: { showId: true, seasonNumber: true, episodeNumber: true },
      take: 2,
    });
    expect(getDetailsSettled.mock.calls[0][0]).toEqual([
      { mediaType: "tv", tmdbId: 2 },
      { mediaType: "tv", tmdbId: 1 },
    ]);
    expect(mockUserId).not.toHaveBeenCalled();
  });

  it("never writes the owner's id (or anything else about them) into the file", async () => {
    const body = await (await get(TOKEN)).text();
    expect(body).not.toContain(OWNER);
    expect(body).not.toContain(TOKEN);
    expect(body).not.toMatch(/ORGANIZER|ATTENDEE|CONTACT/);
  });

  it("leaves out an episode the owner has watched", async () => {
    episodeFindMany.mockResolvedValue([{ showId: 1, seasonNumber: 1, episodeNumber: 2 }]);
    const body = await (await get(TOKEN)).text();
    expect(body).not.toContain("UID:tv-1-");
    expect(body).toContain("UID:tv-2-s1-e2@watch-wave");
  });

  it("keeps the shows that loaded when one TMDB lookup failed", async () => {
    getDetailsSettled.mockResolvedValue([tv(1, "Alpha", "2026-12-15")]);
    const res = await get(TOKEN);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("UID:tv-1-s1-e2@watch-wave");
  });

  it("answers an empty 503 when every lookup failed, so the calendar app keeps its copy", async () => {
    getDetailsSettled.mockResolvedValue([]);
    const res = await get(TOKEN);
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("3600");
    expect(await res.text()).toBe("");
    expectSafeHeaders(res);
    expect(episodeFindMany).not.toHaveBeenCalled();
  });

  it("bounds the watched read by two episodes per show, at most 120 for 60 shows", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => i + 1);
    statusFindMany.mockResolvedValue(ids.map((tmdbId) => ({ tmdbId, updatedAt: new Date(Date.UTC(2026, 10, 1, 0, tmdbId)) })));
    groupBy.mockResolvedValue([]);
    getDetailsSettled.mockResolvedValue(
      ids.map((id) => {
        const show = tv(id, `Show ${id}`, "2026-12-20");
        return { ...show, media: { ...show.media, lastEpisode: { ...show.media.nextEpisode, episodeNumber: 1, airDate: "2026-12-08" } } };
      }),
    );
    expect((await get(TOKEN)).status).toBe(200);
    const arg = episodeFindMany.mock.calls[0][0];
    expect(arg.where.OR).toHaveLength(120);
    expect(arg.take).toBe(120);
    expect(arg.where.userId).toBe(OWNER);
  });

  it("never asks about a candidate missing a number (Prisma would drop that filter and match the whole show)", async () => {
    const alpha = tv(1, "Alpha", "2026-12-15");
    const broken = { ...alpha, media: { ...alpha.media, nextEpisode: { ...alpha.media.nextEpisode, episodeNumber: undefined } } };
    getDetailsSettled.mockResolvedValue([tv(2, "Beta", "2026-12-20"), broken]);
    expect((await get(TOKEN)).status).toBe(200);
    const arg = episodeFindMany.mock.calls[0][0];
    expect(arg.where.OR).toEqual([{ showId: 2, seasonNumber: 1, episodeNumber: 2 }]);
    expect(arg.take).toBe(1);

    episodeFindMany.mockClear();
    // Nothing left to ask about: no query at all.
    getDetailsSettled.mockResolvedValue([broken]);
    statusFindMany.mockResolvedValue([]);
    await get(TOKEN);
    expect(episodeFindMany).not.toHaveBeenCalled();
  });

  describe("partial TMDB failure", () => {
    const followed = (n: number) =>
      statusFindMany.mockResolvedValue(
        Array.from({ length: n }, (_, i) => ({ tmdbId: i + 1, updatedAt: new Date(Date.UTC(2026, 10, 1, 0, n - i)) })),
      );
    const loaded = (n: number) =>
      getDetailsSettled.mockResolvedValue(Array.from({ length: n }, (_, i) => tv(i + 1, `Show ${i + 1}`, "2026-12-20")));
    beforeEach(() => groupBy.mockResolvedValue([]));

    it("serves the file when exactly half of the lookups succeeded", async () => {
      followed(4);
      loaded(2);
      const res = await get(TOKEN);
      expect(res.status).toBe(200);
      expect(res.headers.get("retry-after")).toBeNull();
    });

    it("answers 503 with Retry-After when fewer than half succeeded, without reading watched episodes", async () => {
      followed(5);
      loaded(2);
      const res = await get(TOKEN);
      expect(res.status).toBe(503);
      expect(res.headers.get("retry-after")).toBe("3600");
      expect(await res.text()).toBe("");
      expectSafeHeaders(res);
      expect(episodeFindMany).not.toHaveBeenCalled();
    });
  });

  it("serves a valid empty calendar to a user who follows nothing", async () => {
    groupBy.mockResolvedValue([]);
    statusFindMany.mockResolvedValue([]);
    getDetailsSettled.mockResolvedValue([]);
    const res = await get(TOKEN);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).not.toContain("BEGIN:VEVENT");
    expect(episodeFindMany).not.toHaveBeenCalled();
  });

  it("answers an empty 503 for a database failure and logs neither the token nor the error's message", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    feedFindUnique.mockRejectedValue(Object.assign(new Error(`query failed for ${TOKEN}`), { code: "P2021" }));
    const res = await get(TOKEN);
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("3600");
    expect(await res.text()).toBe("");
    expectSafeHeaders(res);
    expect(JSON.stringify(error.mock.calls)).not.toContain(TOKEN);
    expect(error).toHaveBeenCalledWith("/cal failed", { name: "Error", code: "P2021" });
    error.mockRestore();
  });
});

// These take a user id or resolve a token to one. As server actions they would be callable from any client.
describe("the feed's id-taking reads", () => {
  it.each(["src/lib/queries/followedShows.ts", "src/lib/queries/calendarFeed.ts"])("%s is not a server action file", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(/^\s*["']use server["']/m);
  });
});
