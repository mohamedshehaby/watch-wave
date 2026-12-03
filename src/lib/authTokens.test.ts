import { beforeEach, describe, expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({
  db: {
    authToken: { deleteMany: vi.fn(), create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    authEmailRequest: { deleteMany: vi.fn(), count: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/db", () => ({ default: db }));

import {
  allowAuthEmail,
  consumeToken,
  EMAIL_LIMIT_PER_HOUR,
  hashToken,
  IP_LIMIT_PER_HOUR,
  isWellFormedToken,
  issueToken,
  TOKEN_TTL_MS,
} from "./authTokens";

beforeEach(() => {
  vi.resetAllMocks();
  db.authToken.deleteMany.mockReturnValue("delete-op");
  db.authToken.create.mockReturnValue("create-op");
});

describe("hashToken", () => {
  it("is a deterministic SHA-256 hex digest, never the token itself", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken("abc")).not.toContain("abc");
    expect(hashToken("abc")).not.toBe(hashToken("abd"));
  });
});

describe("TTL", () => {
  it("is 1 hour for reset and 24 hours for verification", () => {
    expect(TOKEN_TTL_MS.RESET_PASSWORD).toBe(60 * 60 * 1000);
    expect(TOKEN_TTL_MS.VERIFY_EMAIL).toBe(24 * 60 * 60 * 1000);
  });
});

describe("issueToken", () => {
  it("returns a 32-byte base64url token, stores only its hash, and drops the user's older tokens of that purpose", async () => {
    const before = Date.now();
    const token = await issueToken("u1", "RESET_PASSWORD");
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isWellFormedToken(token)).toBe(true);
    expect(db.authToken.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", purpose: "RESET_PASSWORD" } });
    // delete-then-create is one transaction, so a failed create cannot leave the user with no link
    expect(db.$transaction).toHaveBeenCalledWith(["delete-op", "create-op"]);
    const { data } = db.authToken.create.mock.calls[0][0];
    expect(data.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(data)).not.toContain(token);
    expect(data.expiresAt.getTime()).toBeGreaterThanOrEqual(before + TOKEN_TTL_MS.RESET_PASSWORD);
    expect(data.expiresAt.getTime()).toBeLessThan(before + TOKEN_TTL_MS.RESET_PASSWORD + 5000);
  });

  it("returns a different token every time", async () => {
    expect(await issueToken("u1", "VERIFY_EMAIL")).not.toBe(await issueToken("u1", "VERIFY_EMAIL"));
  });
});

describe("isWellFormedToken", () => {
  it.each([undefined, "", "bogus", "a".repeat(42), "a".repeat(44), "a".repeat(42) + "!", ["x"]])(
    "rejects %s",
    (t) => expect(isWellFormedToken(t)).toBe(false),
  );
});

describe("consumeToken", () => {
  const token = "A".repeat(43);
  const row = { id: "t1", userId: "u1", purpose: "RESET_PASSWORD" };

  it("marks an unused, unexpired token used and returns its user", async () => {
    db.authToken.findUnique.mockResolvedValue(row);
    db.authToken.updateMany.mockResolvedValue({ count: 1 });
    expect(await consumeToken(token, "RESET_PASSWORD")).toBe("u1");
    expect(db.authToken.findUnique).toHaveBeenCalledWith({ where: { tokenHash: hashToken(token) } });
    const { where, data } = db.authToken.updateMany.mock.calls[0][0];
    expect(where).toMatchObject({ id: "t1", usedAt: null, expiresAt: { gt: expect.any(Date) } });
    expect(data.usedAt).toBeInstanceOf(Date);
  });

  it("fails on reuse or expiry (the conditional update matches nothing)", async () => {
    db.authToken.findUnique.mockResolvedValue(row);
    db.authToken.updateMany.mockResolvedValue({ count: 0 });
    expect(await consumeToken(token, "RESET_PASSWORD")).toBeNull();
  });

  it("fails for the wrong purpose without consuming", async () => {
    db.authToken.findUnique.mockResolvedValue(row);
    expect(await consumeToken(token, "VERIFY_EMAIL")).toBeNull();
    expect(db.authToken.updateMany).not.toHaveBeenCalled();
  });

  it("fails for an unknown token", async () => {
    db.authToken.findUnique.mockResolvedValue(null);
    expect(await consumeToken(token, "RESET_PASSWORD")).toBeNull();
  });

  it("uses the given transaction client instead of the default one", async () => {
    const tx = {
      authToken: {
        findUnique: vi.fn().mockResolvedValue(row),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    expect(await consumeToken(token, "RESET_PASSWORD", tx as never)).toBe("u1");
    expect(db.authToken.findUnique).not.toHaveBeenCalled();
  });

  it("never touches the db for a malformed token", async () => {
    expect(await consumeToken("bogus", "RESET_PASSWORD")).toBeNull();
    expect(db.authToken.findUnique).not.toHaveBeenCalled();
  });
});

describe("allowAuthEmail", () => {
  it("allows and records a request under both limits, keyed by hashes, never the raw email or IP", async () => {
    db.authEmailRequest.count.mockResolvedValue(0);
    expect(await allowAuthEmail({ email: "Ada@Example.com", ip: "203.0.113.9" })).toBe(true);
    const { data } = db.authEmailRequest.createMany.mock.calls[0][0];
    expect(data).toEqual([{ key: `email:${hashToken("ada@example.com")}` }, { key: `ip:${hashToken("203.0.113.9")}` }]);
    expect(JSON.stringify(db.authEmailRequest.createMany.mock.calls)).not.toMatch(/ada|203\.0/i);
  });

  it("refuses, and records nothing, once the email has hit its hourly limit", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("email:") ? EMAIL_LIMIT_PER_HOUR : 0),
    );
    expect(await allowAuthEmail({ email: "a@b.com", ip: "1.2.3.4" })).toBe(false);
    expect(db.authEmailRequest.createMany).not.toHaveBeenCalled();
  });

  it("refuses once the IP has hit its hourly limit", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("ip:") ? IP_LIMIT_PER_HOUR : 0),
    );
    expect(await allowAuthEmail({ email: "a@b.com", ip: "1.2.3.4" })).toBe(false);
  });

  it("counts only the last hour and prunes older rows", async () => {
    db.authEmailRequest.count.mockResolvedValue(0);
    const before = Date.now();
    await allowAuthEmail({ email: "a@b.com", ip: null });
    const since = db.authEmailRequest.count.mock.calls[0][0].where.createdAt.gt.getTime();
    expect(before - since).toBeGreaterThanOrEqual(60 * 60 * 1000 - 5);
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledWith({ where: { createdAt: { lt: expect.any(Date) } } });
    // No IP known: only the email is counted and recorded.
    expect(db.authEmailRequest.count).toHaveBeenCalledTimes(1);
    expect(db.authEmailRequest.createMany.mock.calls[0][0].data).toHaveLength(1);
  });
});
