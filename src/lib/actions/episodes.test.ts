import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUserId, createMany, deleteMany, updateMany, findMany, transaction, allow, logFailure } = vi.hoisted(() => ({
  allow: vi.fn(),
  logFailure: vi.fn(),
  mockUserId: vi.fn(),
  createMany: vi.fn(),
  deleteMany: vi.fn(),
  updateMany: vi.fn(),
  findMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockUserId }));
vi.mock("@/lib/authTokens", () => ({ allowEpisodeWrite: allow }));
vi.mock("@/lib/authEmails", () => ({ logFailure }));
vi.mock("@/lib/db", () => ({
  default: { episodeWatch: { createMany, deleteMany, updateMany, findMany }, $transaction: transaction },
}));

import {
  getLastWatchedPerShow,
  getWatchedEpisodes,
  setEpisodeWatched,
  setSeasonWatched,
} from "@/lib/actions/episodes";

const ep = { showId: 1399, seasonNumber: 1, episodeNumber: 2 };
const t1 = new Date("2026-11-01T10:00:00Z");
const t2 = new Date("2026-11-02T10:00:00Z");
const row = (showId: number, s: number, e: number, watchedAt: Date) => ({
  showId,
  seasonNumber: s,
  episodeNumber: e,
  watchedAt,
});
const season = { showId: 1399, seasonNumber: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  mockUserId.mockResolvedValue("u1");
  allow.mockResolvedValue(true);
  transaction.mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops));
  createMany.mockResolvedValue({ count: 0 });
  updateMany.mockResolvedValue({ count: 0 });
  deleteMany.mockResolvedValue({ count: 0 });
  findMany.mockResolvedValue([]);
});

describe("setEpisodeWatched", () => {
  it("marks with one createMany that skips duplicates", async () => {
    expect(await setEpisodeWatched({ ...ep, watched: true })).toEqual({ watched: true });
    expect(createMany).toHaveBeenCalledWith({
      data: [{ userId: "u1", ...ep, watchedAt: expect.any(Date) }],
      skipDuplicates: true,
    });
  });
  it("unmarks with deleteMany scoped to the user", async () => {
    expect(await setEpisodeWatched({ ...ep, watched: false })).toEqual({ watched: false });
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", ...ep } });
  });
  it("rejects season 0 and episode 0", async () => {
    await expect(setEpisodeWatched({ ...ep, seasonNumber: 0, watched: true })).rejects.toThrow();
    await expect(setEpisodeWatched({ ...ep, episodeNumber: 0, watched: true })).rejects.toThrow();
    await expect(
      setSeasonWatched({ ...season, seasonNumber: 0, episodeNumbers: [1], watched: true }),
    ).rejects.toThrow();
    await expect(setSeasonWatched({ ...season, episodeNumbers: [0], watched: true })).rejects.toThrow();
  });
});

describe("setSeasonWatched", () => {
  it("marks every episode in ONE createMany sharing one timestamp", async () => {
    createMany.mockResolvedValue({ count: 2 });
    expect(await setSeasonWatched({ ...season, episodeNumbers: [1, 2, 3], watched: true })).toEqual({ count: 2 });
    expect(createMany).toHaveBeenCalledTimes(1);
    const { data, skipDuplicates } = createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(data.map((r: { episodeNumber: number }) => r.episodeNumber)).toEqual([1, 2, 3]);
    expect(new Set(data.map((r: { watchedAt: Date }) => r.watchedAt.getTime())).size).toBe(1);
  });
  it("bumps already-watched episodes to the shared timestamp, in one transaction", async () => {
    await setSeasonWatched({ ...season, episodeNumbers: [1, 2, 3], watched: true });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { userId: "u1", ...season, episodeNumber: { in: [1, 2, 3] } },
      data: { watchedAt: createMany.mock.calls[0][0].data[0].watchedAt },
    });
  });
  it("unmarks in ONE deleteMany", async () => {
    deleteMany.mockResolvedValue({ count: 3 });
    expect(await setSeasonWatched({ ...season, episodeNumbers: [1, 2, 3], watched: false })).toEqual({ count: 3 });
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", ...season, episodeNumber: { in: [1, 2, 3] } },
    });
  });
  it("answers { count: 0 } for an empty list without touching the db; rejects 501 numbers", async () => {
    expect(await setSeasonWatched({ ...season, episodeNumbers: [], watched: true })).toEqual({ count: 0 });
    expect(transaction).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
    expect(deleteMany).not.toHaveBeenCalled();
    const many = Array.from({ length: 501 }, (_, i) => i + 1);
    await expect(setSeasonWatched({ ...season, episodeNumbers: many, watched: true })).rejects.toThrow();
  });
});

describe("getWatchedEpisodes", () => {
  it("selects season and episode for this user and show, in order", async () => {
    findMany.mockResolvedValue([{ seasonNumber: 1, episodeNumber: 1 }]);
    expect(await getWatchedEpisodes(1399)).toEqual([{ seasonNumber: 1, episodeNumber: 1 }]);
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: "u1", showId: 1399 },
      select: { seasonNumber: true, episodeNumber: true },
      orderBy: [{ seasonNumber: "asc" }, { episodeNumber: "asc" }],
    });
  });
  it.each([0, -1, 1.5, NaN])("throws on invalid show id %s, even signed out", async (bad) => {
    mockUserId.mockResolvedValue(null);
    await expect(getWatchedEpisodes(bad)).rejects.toThrow();
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe("getLastWatchedPerShow", () => {
  it("returns one row per show, most recent first, whatever order the db returns", async () => {
    findMany.mockResolvedValue([row(1, 1, 1, t1), row(2, 1, 1, t2), row(1, 1, 2, t2), row(2, 1, 4, t1)]);
    expect(await getLastWatchedPerShow(6)).toEqual([row(1, 1, 2, t2), row(2, 1, 1, t2)]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "u1" } }));
  });
  it("breaks a timestamp tie by highest season, then highest episode", async () => {
    findMany.mockResolvedValue([row(1, 1, 9, t1), row(1, 2, 1, t1), row(1, 2, 3, t1), row(1, 1, 10, t1)]);
    expect(await getLastWatchedPerShow(6)).toEqual([row(1, 2, 3, t1)]);
  });
  it("slices to limit", async () => {
    findMany.mockResolvedValue([row(1, 1, 1, t1), row(2, 1, 1, t2), row(3, 1, 1, new Date("2026-11-03"))]);
    expect(await getLastWatchedPerShow(2)).toHaveLength(2);
  });
  it.each([0, -1, 1.5, NaN])("answers [] for limit %s without touching the db", async (bad) => {
    expect(await getLastWatchedPerShow(bad)).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe("signed out", () => {
  beforeEach(() => mockUserId.mockResolvedValue(null));
  it("mutations still throw on invalid input (parse runs before the session check)", async () => {
    await expect(setEpisodeWatched({ ...ep, seasonNumber: 0, watched: true })).rejects.toThrow();
    await expect(setSeasonWatched({ ...season, episodeNumbers: [0], watched: true })).rejects.toThrow();
  });
  it("mutations answer unauthenticated, reads answer [], and the db is never touched", async () => {
    expect(await setEpisodeWatched({ ...ep, watched: true })).toEqual({ error: "unauthenticated" });
    expect(await setSeasonWatched({ ...season, episodeNumbers: [1], watched: false })).toEqual({
      error: "unauthenticated",
    });
    expect(await getWatchedEpisodes(1399)).toEqual([]);
    expect(await getLastWatchedPerShow(6)).toEqual([]);
    for (const m of [createMany, deleteMany, updateMany, findMany, transaction]) expect(m).not.toHaveBeenCalled();
  });
});

describe("episode writes are bounded and throttled", () => {
  const many = { ...season, episodeNumbers: [1, 2, 3], watched: true };

  it("counts one attempt per write that adds rows, for the user", async () => {
    await setEpisodeWatched({ ...ep, watched: true });
    await setSeasonWatched(many);
    expect(allow.mock.calls).toEqual([["u1"], ["u1"]]);
  });

  it("never counts or refuses un-ticking, an empty season or a signed-out call", async () => {
    allow.mockResolvedValue(false);
    expect(await setEpisodeWatched({ ...ep, watched: false })).toEqual({ watched: false });
    expect(await setSeasonWatched({ ...many, watched: false })).toEqual({ count: 0 });
    expect(await setSeasonWatched({ ...many, episodeNumbers: [] })).toEqual({ count: 0 });
    mockUserId.mockResolvedValue(null);
    expect(await setEpisodeWatched({ ...ep, watched: true })).toEqual({ error: "unauthenticated" });
    expect(allow).not.toHaveBeenCalled();
  });

  it("throws past the limit without writing, so the client rolls back and shows the save-failed toast", async () => {
    allow.mockResolvedValue(false);
    await expect(setEpisodeWatched({ ...ep, watched: true })).rejects.toThrow("episode write refused");
    await expect(setSeasonWatched(many)).rejects.toThrow("episode write refused");
    expect(createMany).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("fails closed when the throttle throws: no write, and only the error's name and code are logged", async () => {
    allow.mockRejectedValue(new Error("db down: u1"));
    const thrown = await setSeasonWatched(many).catch((e: Error) => e);
    expect((thrown as Error).message).toBe("episode write failed");
    expect(logFailure).toHaveBeenCalledWith("episode write throttle", expect.any(Error));
    expect(createMany).not.toHaveBeenCalled();
  });

  it("refuses ids and numbers Postgres could not hold, before the session", async () => {
    mockUserId.mockClear();
    const bad = [
      { ...ep, showId: 2147483648 },
      { ...ep, seasonNumber: 2147483648 },
      { ...ep, episodeNumber: 2147483648 },
      { ...ep, episodeNumber: 1.5 },
    ];
    for (const input of bad) await expect(setEpisodeWatched({ ...input, watched: true })).rejects.toThrow();
    await expect(setSeasonWatched({ ...many, showId: 2147483648 })).rejects.toThrow();
    await expect(setSeasonWatched({ ...many, episodeNumbers: [1, 2147483648] })).rejects.toThrow();
    await expect(setSeasonWatched({ ...many, episodeNumbers: Array.from({ length: 501 }, (_, i) => i + 1) })).rejects.toThrow();
    await expect(getWatchedEpisodes(2147483648)).rejects.toThrow();
    expect(mockUserId).not.toHaveBeenCalled();
    expect(allow).not.toHaveBeenCalled();
  });

  it("still takes a year-numbered season and a daily show's episode number (Guiding Light S1 E15762)", async () => {
    expect(await setEpisodeWatched({ showId: 2147483647, seasonNumber: 2024, episodeNumber: 9000, watched: true })).toEqual({ watched: true });
    const key = { showId: 875, seasonNumber: 1, episodeNumber: 15762 };
    expect(await setEpisodeWatched({ ...key, watched: true })).toEqual({ watched: true });
    expect(await setEpisodeWatched({ ...key, watched: false })).toEqual({ watched: false });
    await expect(
      setSeasonWatched({ showId: 875, seasonNumber: 1, episodeNumbers: [15761, 15762], watched: true }),
    ).resolves.toHaveProperty("count");
  });
});
