import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUserId, findUnique, createMany, updateMany, deleteMany } = vi.hoisted(() => ({
  mockUserId: vi.fn(),
  findUnique: vi.fn(),
  createMany: vi.fn(),
  updateMany: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockUserId }));
vi.mock("@/lib/db", () => ({ default: { calendarFeed: { findUnique, createMany, updateMany, deleteMany } } }));

import { getCalendarFeed, resetCalendarFeed, setCalendarFeed } from "@/lib/actions/calendarFeed";
import { isWellFormedToken } from "@/lib/authTokens";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const writes = () => [createMany, updateMany, deleteMany].flatMap((f) => f.mock.calls);
const calls = () => [findUnique, ...[createMany, updateMany, deleteMany]].flatMap((f) => f.mock.calls);

beforeEach(() => {
  vi.clearAllMocks();
  mockUserId.mockResolvedValue("u1");
  findUnique.mockResolvedValue({ token: TOKEN });
  createMany.mockResolvedValue({ count: 1 });
  updateMany.mockResolvedValue({ count: 1 });
  deleteMany.mockResolvedValue({ count: 1 });
});

describe("getCalendarFeed", () => {
  it("answers the signed-in user's own token, read by the session's user id", async () => {
    expect(await getCalendarFeed()).toEqual({ token: TOKEN });
    expect(findUnique).toHaveBeenCalledWith({ where: { userId: "u1" }, select: { token: true } });
  });

  it("answers null when the feed is off, and null without any query when signed out", async () => {
    findUnique.mockResolvedValue(null);
    expect(await getCalendarFeed()).toEqual({ token: null });
    vi.clearAllMocks();
    mockUserId.mockResolvedValue(null);
    expect(await getCalendarFeed()).toEqual({ token: null });
    expect(calls()).toHaveLength(0);
  });
});

describe("setCalendarFeed", () => {
  it("rejects malformed input before reading the session", async () => {
    await expect(setCalendarFeed({ enabled: "yes" } as never)).rejects.toThrow();
    await expect(setCalendarFeed(undefined as never)).rejects.toThrow();
    expect(mockUserId).not.toHaveBeenCalled();
  });

  it("answers unauthenticated and writes nothing when signed out", async () => {
    mockUserId.mockResolvedValue(null);
    expect(await setCalendarFeed({ enabled: true })).toEqual({ error: "unauthenticated" });
    expect(await setCalendarFeed({ enabled: false })).toEqual({ error: "unauthenticated" });
    expect(calls()).toHaveLength(0);
  });

  it("on: inserts a fresh 32-byte token only if the user has none, then answers the stored one", async () => {
    expect(await setCalendarFeed({ enabled: true })).toEqual({ token: TOKEN });
    expect(createMany).toHaveBeenCalledTimes(1);
    const arg = createMany.mock.calls[0][0];
    expect(arg.skipDuplicates).toBe(true);
    expect(arg.data).toHaveLength(1);
    expect(arg.data[0].userId).toBe("u1");
    expect(isWellFormedToken(arg.data[0].token)).toBe(true);
    // A double submit loses the insert (skipDuplicates) and still answers the first token: the re-read.
    expect(findUnique).toHaveBeenCalledWith({ where: { userId: "u1" }, select: { token: true } });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("on: every call offers a different token", async () => {
    await setCalendarFeed({ enabled: true });
    await setCalendarFeed({ enabled: true });
    const [a, b] = createMany.mock.calls.map(([arg]) => arg.data[0].token);
    expect(a).not.toBe(b);
  });

  it("off: deletes only the user's own row and is idempotent", async () => {
    deleteMany.mockResolvedValue({ count: 0 });
    expect(await setCalendarFeed({ enabled: false })).toEqual({ token: null });
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(writes()).toHaveLength(1);
  });
});

describe("resetCalendarFeed", () => {
  it("answers unauthenticated and writes nothing when signed out", async () => {
    mockUserId.mockResolvedValue(null);
    expect(await resetCalendarFeed()).toEqual({ error: "unauthenticated" });
    expect(calls()).toHaveLength(0);
  });

  it("replaces the user's own token with a fresh one and answers what is stored", async () => {
    const NEW = "zYx-_0123456789abcdefghijklmnopqrstuvwxyzAB";
    findUnique.mockResolvedValue({ token: NEW });
    expect(await resetCalendarFeed()).toEqual({ token: NEW });
    expect(updateMany).toHaveBeenCalledTimes(1);
    const arg = updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ userId: "u1" });
    expect(isWellFormedToken(arg.data.token)).toBe(true);
    expect(createMany).not.toHaveBeenCalled();
  });

  it("never turns on a feed that is off", async () => {
    updateMany.mockResolvedValue({ count: 0 });
    findUnique.mockResolvedValue(null);
    expect(await resetCalendarFeed()).toEqual({ token: null });
    expect(createMany).not.toHaveBeenCalled();
  });
});
