import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCurrentUserId,
  mockFindUnique,
  mockUpdate,
  mockDelete,
  mockFavoriteCount,
  mockWatchStatusCount,
  mockRatingCount,
  mockTokenDeleteMany,
  mockTransaction,
  mockAllow,
  mockClear,
  mockHash,
  mockCompare,
  mockLogFailure,
} = vi.hoisted(() => ({
  mockTokenDeleteMany: vi.fn(),
  mockTransaction: vi.fn(),
  mockAllow: vi.fn(),
  mockClear: vi.fn(),
  mockHash: vi.fn(),
  mockCompare: vi.fn(),
  mockLogFailure: vi.fn(),
  mockCurrentUserId: vi.fn(),
  mockFindUnique: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockFavoriteCount: vi.fn(),
  mockWatchStatusCount: vi.fn(),
  mockRatingCount: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/db", () => ({
  default: {
    user: { findUnique: mockFindUnique, update: mockUpdate, delete: mockDelete },
    favorite: { count: mockFavoriteCount },
    watchStatus: { count: mockWatchStatusCount },
    rating: { count: mockRatingCount },
    authToken: { deleteMany: mockTokenDeleteMany },
    $transaction: mockTransaction,
  },
}));
vi.mock("@/lib/authTokens", () => ({ allowPasswordChange: mockAllow, clearSignInFailures: mockClear }));
vi.mock("@/lib/authEmails", () => ({ logFailure: mockLogFailure }));
vi.mock("bcrypt", () => ({ default: { hash: mockHash, compare: mockCompare } }));

import {
  changePassword,
  deleteAccount,
  getLibraryCounts,
  setPassword,
  signOutEverywhere,
  updateName,
} from "@/lib/actions/account";

beforeEach(() => {
  vi.resetAllMocks();
  mockTransaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
  mockHash.mockResolvedValue("new-hash");
  mockClear.mockResolvedValue(undefined);
});

// The one write both password actions make: the hash, the mark that ends older sessions, the reset links.
function expectPasswordWritten(userId: string) {
  expect(mockHash).toHaveBeenCalledWith("new-password", 10);
  const { where, data, select } = mockUpdate.mock.calls[0][0];
  expect(where).toEqual({ id: userId });
  expect(select).toEqual({ email: true });
  expect(data.hashedPassword).toBe("new-hash");
  expect(Math.abs(Date.now() - data.passwordChangedAt.getTime())).toBeLessThan(5000);
  expect(mockTokenDeleteMany).toHaveBeenCalledWith({ where: { userId, purpose: "RESET_PASSWORD" } });
  expect(mockTransaction).toHaveBeenCalledTimes(1);
}

describe("changePassword", () => {
  const input = { current: "old-password", next: "new-password" };
  function signedIn() {
    mockCurrentUserId.mockResolvedValue("u1");
    mockAllow.mockResolvedValue(true);
    mockFindUnique.mockResolvedValue({ hashedPassword: "old-hash" });
    mockCompare.mockResolvedValue(true);
    mockUpdate.mockResolvedValue({ email: "Ada@Example.com" });
  }

  it("writes the hash and passwordChangedAt, drops reset links and clears the sign-in counter", async () => {
    signedIn();
    expect(await changePassword(input)).toEqual({ ok: true });
    expect(mockAllow).toHaveBeenCalledWith("u1");
    expect(mockCompare).toHaveBeenCalledWith("old-password", "old-hash");
    expectPasswordWritten("u1");
    expect(mockClear).toHaveBeenCalledWith("Ada@Example.com");
  });

  it("still succeeds when clearing the sign-in counter fails", async () => {
    signedIn();
    mockClear.mockRejectedValue(new Error("db down"));
    expect(await changePassword(input)).toEqual({ ok: true });
    expect(mockLogFailure).toHaveBeenCalledWith("sign-in counter clear", expect.any(Error));
  });

  it("answers wrongPassword without writing", async () => {
    signedIn();
    mockCompare.mockResolvedValue(false);
    expect(await changePassword(input)).toEqual({ error: "wrongPassword" });
    expect(mockHash).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it.each([{ current: "old-password", next: "short" }, { current: "old-password" }, null, undefined])(
    "answers passwordTooShort for %j before the session, the throttle or bcrypt",
    async (bad) => {
      expect(await changePassword(bad as any)).toEqual({ error: "passwordTooShort" });
      expect(mockCurrentUserId).not.toHaveBeenCalled();
      expect(mockAllow).not.toHaveBeenCalled();
      expect(mockCompare).not.toHaveBeenCalled();
    },
  );

  it("answers wrongPassword for a current password that is not a string, without spending an attempt", async () => {
    expect(await changePassword({ current: 5, next: "new-password" } as any)).toEqual({ error: "wrongPassword" });
    expect(mockAllow).not.toHaveBeenCalled();
  });

  it("answers unauthenticated without touching the throttle", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await changePassword(input)).toEqual({ error: "unauthenticated" });
    expect(mockAllow).not.toHaveBeenCalled();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("answers tooManyAttempts before the lookup and bcrypt", async () => {
    signedIn();
    mockAllow.mockResolvedValue(false);
    expect(await changePassword(input)).toEqual({ error: "tooManyAttempts" });
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockCompare).not.toHaveBeenCalled();
  });

  it("fails closed when the throttle throws: no lookup, no bcrypt, no write, and only name and code logged", async () => {
    signedIn();
    const err = Object.assign(new Error("secret detail"), { code: "P1001" });
    mockAllow.mockRejectedValue(err);
    await expect(changePassword(input)).rejects.toThrow("password change failed");
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockCompare).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockLogFailure).toHaveBeenCalledWith("password change", err);
  });

  it("answers noPassword for an account without a hash, still counting the attempt", async () => {
    signedIn();
    mockFindUnique.mockResolvedValue({ hashedPassword: null });
    expect(await changePassword(input)).toEqual({ error: "noPassword" });
    expect(mockAllow).toHaveBeenCalled();
    expect(mockCompare).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("never passes the raw error on when the write throws", async () => {
    signedIn();
    mockTransaction.mockRejectedValue(new Error("Invalid `prisma.user.update()` invocation: new-hash"));
    const thrown = await changePassword(input).catch((e: Error) => e);
    expect((thrown as Error).message).toBe("password change failed");
    expect(mockClear).not.toHaveBeenCalled();
  });
});

describe("setPassword", () => {
  it("writes only while the account still has no password, under the change throttle", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    mockAllow.mockResolvedValue(true);
    mockFindUnique.mockResolvedValue({ hashedPassword: null });
    mockUpdate.mockResolvedValue({ email: "ada@example.com" });
    mockTransaction.mockImplementation(async (ops: unknown[]) => Promise.all(ops));
    expect(await setPassword({ next: "new-password" })).toEqual({ ok: true });
    expect(mockAllow).toHaveBeenCalledWith("u1");
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "u1", hashedPassword: null } }));
    expect(mockClear).toHaveBeenCalledWith("ada@example.com");
  });

  it("answers tooManyAttempts without reading when throttled", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    mockAllow.mockResolvedValue(false);
    expect(await setPassword({ next: "new-password" })).toEqual({ error: "tooManyAttempts" });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("answers hasPassword when a racing call set one first", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    mockAllow.mockResolvedValue(true);
    mockFindUnique.mockResolvedValue({ hashedPassword: null });
    mockTransaction.mockRejectedValue(Object.assign(new Error("not found"), { code: "P2025" }));
    expect(await setPassword({ next: "new-password" })).toEqual({ error: "hasPassword" });
  });

  it("answers hasPassword without writing when the account already has one", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    mockAllow.mockResolvedValue(true);
    mockFindUnique.mockResolvedValue({ hashedPassword: "old-hash" });
    expect(await setPassword({ next: "new-password" })).toEqual({ error: "hasPassword" });
    expect(mockHash).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it.each([{ next: "short" }, {}, null])("answers passwordTooShort for %j", async (bad) => {
    expect(await setPassword(bad as any)).toEqual({ error: "passwordTooShort" });
    expect(mockCurrentUserId).not.toHaveBeenCalled();
  });

  it("answers unauthenticated without reading", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await setPassword({ next: "new-password" })).toEqual({ error: "unauthenticated" });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("logs and rethrows bare when the write fails", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    mockAllow.mockResolvedValue(true);
    mockFindUnique.mockResolvedValue({ hashedPassword: null });
    mockTransaction.mockRejectedValue(new Error("boom"));
    await expect(setPassword({ next: "new-password" })).rejects.toThrow("password set failed");
    expect(mockLogFailure).toHaveBeenCalledWith("password set", expect.any(Error));
  });
});

describe("signOutEverywhere", () => {
  it("stamps passwordChangedAt and nothing else", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    expect(await signOutEverywhere()).toEqual({ ok: true });
    const { where, data } = mockUpdate.mock.calls[0][0];
    expect(where).toEqual({ id: "u1" });
    expect(Object.keys(data)).toEqual(["passwordChangedAt"]);
    expect(Math.abs(Date.now() - data.passwordChangedAt.getTime())).toBeLessThan(5000);
  });

  it("answers unauthenticated without writing", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await signOutEverywhere()).toEqual({ error: "unauthenticated" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("logs and rethrows bare when the write fails", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    mockUpdate.mockRejectedValue(new Error("boom"));
    await expect(signOutEverywhere()).rejects.toThrow("sign out everywhere failed");
  });
});

describe("updateName", () => {
  it("strips NUL, which Postgres would refuse, and treats a NUL-only name as invalid", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    expect(await updateName({ name: "A\0da" })).toEqual({ name: "Ada" });
    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: "u1" }, data: { name: "Ada" } });
    expect(await updateName({ name: "\0" })).toEqual({ error: "invalid" });
  });

  it("returns unauthenticated without writing", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await updateName({ name: "Ada" })).toEqual({ error: "unauthenticated" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("trims and stores the name", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    expect(await updateName({ name: "  Ada  " })).toEqual({ name: "Ada" });
    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: "user1" }, data: { name: "Ada" } });
  });
  it.each(["", "   ", "x".repeat(51)])("rejects %j as invalid without writing", async (name) => {
    mockCurrentUserId.mockResolvedValue("user1");
    expect(await updateName({ name })).toEqual({ error: "invalid" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe("deleteAccount", () => {
  it("returns unauthenticated without deleting", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await deleteAccount({ confirmEmail: "ada@example.com" })).toEqual({ error: "unauthenticated" });
    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
  it("returns mismatch and deletes nothing when the email differs", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "ada@example.com" });
    expect(await deleteAccount({ confirmEmail: "bob@example.com" })).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it("accepts the email in another case with surrounding spaces and deletes the user", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "Ada@Example.com" });
    expect(await deleteAccount({ confirmEmail: " ada@example.COM " })).toEqual({ ok: true });
    expect(mockDelete).toHaveBeenCalledWith({ where: { id: "user1" } });
  });
});

describe("hardening", () => {
  it("looks the user up by the current user id", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "a@b.com" });
    await deleteAccount({ confirmEmail: "a@b.com" });
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { id: "user1" }, select: { email: true } });
  });
  it("returns mismatch for a user with null email", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: null });
    expect(await deleteAccount({ confirmEmail: "" })).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it("returns mismatch for whitespace-only confirmEmail", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: null });
    expect(await deleteAccount({ confirmEmail: "   " })).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it.each([null, undefined, {}, { confirmEmail: 5 }, { confirmEmail: null }])("deleteAccount(%j) does not throw", async (input) => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "a@b.com" });
    expect(await deleteAccount(input as any)).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it.each([null, undefined, {}, { name: 5 }, { name: null }])("updateName(%j) does not throw", async (input) => {
    mockCurrentUserId.mockResolvedValue("user1");
    expect(await updateName(input as any)).toEqual({ error: "invalid" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("treats P2025 on delete as success", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "a@b.com" });
    mockDelete.mockRejectedValue({ code: "P2025" });
    expect(await deleteAccount({ confirmEmail: "a@b.com" })).toEqual({ ok: true });
  });
  it("rethrows other delete errors", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "a@b.com" });
    mockDelete.mockRejectedValue(new Error("boom"));
    await expect(deleteAccount({ confirmEmail: "a@b.com" })).rejects.toThrow("boom");
  });
});

describe("getLibraryCounts", () => {
  it("returns zeros when signed out without querying", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getLibraryCounts()).toEqual({ favorites: 0, watchlist: 0, watched: 0, ratings: 0 });
    expect(mockFavoriteCount).not.toHaveBeenCalled();
  });
  it("counts each table for the user, splitting WatchStatus by status", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFavoriteCount.mockResolvedValue(3);
    mockWatchStatusCount.mockImplementation(({ where }) => Promise.resolve(where.status === "WATCHLIST" ? 12 : 48));
    mockRatingCount.mockResolvedValue(7);
    expect(await getLibraryCounts()).toEqual({ favorites: 3, watchlist: 12, watched: 48, ratings: 7 });
    expect(mockFavoriteCount).toHaveBeenCalledWith({ where: { userId: "user1" } });
    expect(mockRatingCount).toHaveBeenCalledWith({ where: { userId: "user1" } });
    expect(mockWatchStatusCount).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHLIST" } });
    expect(mockWatchStatusCount).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHED" } });
  });
});
