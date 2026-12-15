import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUserId, findUnique, createMany, deleteMany } = vi.hoisted(() => ({
  mockUserId: vi.fn(),
  findUnique: vi.fn(),
  createMany: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockUserId }));
vi.mock("@/lib/db", () => ({ default: { publicProfile: { findUnique, createMany, deleteMany } } }));

import { getPublicProfileState, setPublicProfile } from "@/lib/actions/publicProfile";
import { isWellFormedToken } from "@/lib/authTokens";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const calls = () => [findUnique, createMany, deleteMany].flatMap((f) => f.mock.calls);

beforeEach(() => {
  vi.clearAllMocks();
  mockUserId.mockResolvedValue("u1");
  findUnique.mockResolvedValue({ token: TOKEN });
  createMany.mockResolvedValue({ count: 1 });
  deleteMany.mockResolvedValue({ count: 1 });
});

describe("getPublicProfileState", () => {
  it("answers the signed-in user's own token, read by the session's user id", async () => {
    expect(await getPublicProfileState()).toEqual({ token: TOKEN });
    expect(findUnique).toHaveBeenCalledWith({ where: { userId: "u1" }, select: { token: true } });
  });

  it("answers null when off, and null without any query when signed out", async () => {
    findUnique.mockResolvedValue(null);
    expect(await getPublicProfileState()).toEqual({ token: null });
    vi.clearAllMocks();
    mockUserId.mockResolvedValue(null);
    expect(await getPublicProfileState()).toEqual({ token: null });
    expect(calls()).toHaveLength(0);
  });
});

describe("setPublicProfile", () => {
  it("rejects malformed input before reading the session", async () => {
    await expect(setPublicProfile({ enabled: "yes" } as never)).rejects.toThrow();
    await expect(setPublicProfile(undefined as never)).rejects.toThrow();
    expect(mockUserId).not.toHaveBeenCalled();
  });

  it("answers unauthenticated and writes nothing when signed out", async () => {
    mockUserId.mockResolvedValue(null);
    expect(await setPublicProfile({ enabled: true })).toEqual({ error: "unauthenticated" });
    expect(await setPublicProfile({ enabled: false })).toEqual({ error: "unauthenticated" });
    expect(calls()).toHaveLength(0);
  });

  it("on: inserts a fresh 32-byte token only if the user has none, then answers the stored one", async () => {
    expect(await setPublicProfile({ enabled: true })).toEqual({ token: TOKEN });
    const arg = createMany.mock.calls[0][0];
    expect(arg.skipDuplicates).toBe(true);
    expect(arg.data).toHaveLength(1);
    expect(arg.data[0].userId).toBe("u1");
    expect(isWellFormedToken(arg.data[0].token)).toBe(true);
    expect(findUnique).toHaveBeenCalledWith({ where: { userId: "u1" }, select: { token: true } });
  });

  it("on twice keeps the first token: the second insert is skipped and the re-read answers the stored one", async () => {
    expect(await setPublicProfile({ enabled: true })).toEqual({ token: TOKEN });
    createMany.mockResolvedValue({ count: 0 });
    expect(await setPublicProfile({ enabled: true })).toEqual({ token: TOKEN });
    const [a, b] = createMany.mock.calls.map(([arg]) => arg.data[0].token);
    expect(a).not.toBe(b); // the second offer was a different token, and it was not the one answered
  });

  it("off: deletes only the user's own row and is idempotent", async () => {
    deleteMany.mockResolvedValue({ count: 0 });
    expect(await setPublicProfile({ enabled: false })).toEqual({ token: null });
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(createMany).not.toHaveBeenCalled();
  });
});
