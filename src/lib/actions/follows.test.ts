import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const m = vi.hoisted(() => ({
  currentUserId: vi.fn(),
  follow: {
    count: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({ default: { personFollow: m.follow } }));

import { getFollowedPeople, isFollowing, setFollow } from "@/lib/actions/follows";

const brad = { personId: 287, name: "Brad Pitt", profilePath: "/p.jpg", knownForDepartment: "Acting" };
const key = { userId_personId: { userId: "user1", personId: 287 } };
const p2002 = () => new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "6" });

beforeEach(() => {
  vi.clearAllMocks();
  m.currentUserId.mockResolvedValue("user1");
  m.follow.count.mockResolvedValue(3);
  m.follow.findUnique.mockResolvedValue(null);
  m.follow.upsert.mockResolvedValue({});
  m.follow.deleteMany.mockResolvedValue({ count: 1 });
  m.follow.findMany.mockResolvedValue([]);
});

describe("signed out", () => {
  beforeEach(() => m.currentUserId.mockResolvedValue(null));

  it("setFollow answers unauthenticated without touching the db, follow or unfollow", async () => {
    await expect(setFollow({ ...brad, follow: true })).resolves.toEqual({ error: "unauthenticated" });
    await expect(setFollow({ ...brad, follow: false })).resolves.toEqual({ error: "unauthenticated" });
    for (const fn of Object.values(m.follow)) expect(fn).not.toHaveBeenCalled();
  });

  it("reads answer false and [] without touching the db", async () => {
    await expect(isFollowing(287)).resolves.toBe(false);
    await expect(getFollowedPeople()).resolves.toEqual([]);
    for (const fn of Object.values(m.follow)) expect(fn).not.toHaveBeenCalled();
  });
});

describe("input is parsed before the session is read", () => {
  it.each([
    ["a zero id", () => setFollow({ ...brad, personId: 0, follow: true })],
    ["a negative id", () => setFollow({ ...brad, personId: -1, follow: true })],
    ["an id past Postgres INTEGER", () => setFollow({ ...brad, personId: 2147483648, follow: true })],
    ["a fractional id", () => setFollow({ ...brad, personId: 1.5, follow: true })],
    ["a string id", () => setFollow({ ...brad, personId: "287" as unknown as number, follow: true })],
    ["an empty name", () => setFollow({ ...brad, name: "", follow: true })],
    ["a non-boolean follow", () => setFollow({ ...brad, follow: "yes" as unknown as boolean })],
  ])("setFollow with %s throws", async (_n, call) => {
    await expect(call()).rejects.toThrow();
    expect(m.currentUserId).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, 2147483648, Number.NaN, "287" as unknown as number])("isFollowing(%j) is false without a read", async (id) => {
    await expect(isFollowing(id)).resolves.toBe(false);
    expect(m.currentUserId).not.toHaveBeenCalled();
    expect(m.follow.findUnique).not.toHaveBeenCalled();
  });
});

describe("setFollow", () => {
  it("follows: counts the user's rows, then upserts the snapshot (an update keeps createdAt)", async () => {
    await expect(setFollow({ ...brad, follow: true })).resolves.toEqual({ following: true });
    expect(m.follow.count).toHaveBeenCalledWith({ where: { userId: "user1" } });
    expect(m.follow.upsert).toHaveBeenCalledWith({
      where: key,
      create: { userId: "user1", personId: 287, name: "Brad Pitt", profilePath: "/p.jpg", knownForDepartment: "Acting" },
      update: { name: "Brad Pitt", profilePath: "/p.jpg", knownForDepartment: "Acting" },
    });
    expect(m.follow.findUnique).not.toHaveBeenCalled();
  });

  it("unfollows idempotently, scoped by user, without counting or writing a row", async () => {
    m.follow.deleteMany.mockResolvedValue({ count: 0 });
    await expect(setFollow({ ...brad, follow: false })).resolves.toEqual({ following: false });
    expect(m.follow.deleteMany).toHaveBeenCalledWith({ where: { userId: "user1", personId: 287 } });
    expect(m.follow.count).not.toHaveBeenCalled();
    expect(m.follow.upsert).not.toHaveBeenCalled();
  });

  it("answers limit at 200 follows when the person is not already followed", async () => {
    m.follow.count.mockResolvedValue(200);
    await expect(setFollow({ ...brad, follow: true })).resolves.toEqual({ error: "limit" });
    expect(m.follow.findUnique).toHaveBeenCalledWith({ where: key, select: { id: true } });
    expect(m.follow.upsert).not.toHaveBeenCalled();
  });

  it("re-following someone already followed at the cap is not a limit error", async () => {
    m.follow.count.mockResolvedValue(200);
    m.follow.findUnique.mockResolvedValue({ id: "f1" });
    await expect(setFollow({ ...brad, follow: true })).resolves.toEqual({ following: true });
    expect(m.follow.upsert).toHaveBeenCalledTimes(1);
  });

  it("allows the 200th follow", async () => {
    m.follow.count.mockResolvedValue(199);
    await expect(setFollow({ ...brad, follow: true })).resolves.toEqual({ following: true });
  });

  it("a concurrent follow that loses the unique race still answers following", async () => {
    m.follow.upsert.mockRejectedValue(p2002());
    await expect(setFollow({ ...brad, follow: true })).resolves.toEqual({ following: true });
  });

  it("rethrows any other write error", async () => {
    m.follow.upsert.mockRejectedValue(new Error("db down"));
    await expect(setFollow({ ...brad, follow: true })).rejects.toThrow("db down");
  });

  it("coerces the snapshot rather than rejecting it", async () => {
    await setFollow({ ...brad, follow: true, name: "x".repeat(301), profilePath: "https://evil/p.jpg", knownForDepartment: "d".repeat(51) });
    expect(m.follow.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ name: "x".repeat(300), profilePath: null, knownForDepartment: null }) }),
    );
  });

  it.each([
    ["  Directing ", "Directing"],
    ["", null],
    ["   ", null],
    [null, null],
    [42 as unknown as string, null],
  ])("stores the department %j as %j", async (knownForDepartment, stored) => {
    await setFollow({ ...brad, follow: true, knownForDepartment });
    expect(m.follow.upsert.mock.calls[0][0].create.knownForDepartment).toBe(stored);
  });

  it("unfollowing never rejects a snapshot it would coerce", async () => {
    await expect(
      setFollow({ ...brad, follow: false, name: "x".repeat(400), profilePath: "/a/b.jpg", knownForDepartment: "d".repeat(80) }),
    ).resolves.toEqual({ following: false });
  });
});

describe("isFollowing", () => {
  it("looks up the user's own row by the unique key", async () => {
    m.follow.findUnique.mockResolvedValue({ id: "f1" });
    await expect(isFollowing(287)).resolves.toBe(true);
    expect(m.follow.findUnique).toHaveBeenCalledWith({ where: key, select: { id: true } });
    m.follow.findUnique.mockResolvedValue(null);
    await expect(isFollowing(287)).resolves.toBe(false);
  });
});

describe("getFollowedPeople", () => {
  it("returns the user's follows, newest first, with only the snapshot fields", async () => {
    const rows = [brad, { personId: 525, name: "Christopher Nolan", profilePath: null, knownForDepartment: "Directing" }];
    m.follow.findMany.mockResolvedValue(rows);
    await expect(getFollowedPeople()).resolves.toEqual(rows);
    expect(m.follow.findMany).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { personId: true, name: true, profilePath: true, knownForDepartment: true },
    });
  });
});
