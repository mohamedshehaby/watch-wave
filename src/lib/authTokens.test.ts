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
  allowSignIn,
  allowSignUp,
  AUTH_LIMITS,
  clearSignInFailures,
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

describe("auth limits", () => {
  it("keeps every window within the one-hour retention the pruning uses", () => {
    for (const { windowMs } of Object.values(AUTH_LIMITS)) expect(windowMs).toBeLessThanOrEqual(60 * 60 * 1000);
  });
});

describe("allowSignIn", () => {
  const { signInPerEmail, signInPerIp } = AUTH_LIMITS;

  it("allows and records the attempt per email and per IP, under purpose-prefixed hashed keys", async () => {
    db.authEmailRequest.count.mockResolvedValue(0);
    expect(await allowSignIn("Ada@Example.com ", "203.0.113.9")).toBe(true);
    expect(db.authEmailRequest.createMany.mock.calls[0][0].data).toEqual([
      { key: `signin-email:${hashToken("ada@example.com")}` },
      { key: `signin-ip:${hashToken("203.0.113.9")}` },
    ]);
    expect(JSON.stringify(db.authEmailRequest.createMany.mock.calls)).not.toMatch(/ada|203\.0/i);
  });

  it("counts each key over its own window", async () => {
    db.authEmailRequest.count.mockResolvedValue(0);
    const before = Date.now();
    await allowSignIn("a@b.com", "1.2.3.4");
    for (const [{ where }] of db.authEmailRequest.count.mock.calls) {
      const window = where.key.startsWith("signin-email:") ? signInPerEmail.windowMs : signInPerIp.windowMs;
      expect(before - where.createdAt.gt.getTime()).toBeGreaterThanOrEqual(window - 5);
      expect(before - where.createdAt.gt.getTime()).toBeLessThan(window + 5000);
    }
  });

  it("refuses, recording nothing, once the email is at its limit", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("signin-email:") ? signInPerEmail.limit : 0),
    );
    expect(await allowSignIn("a@b.com", "1.2.3.4")).toBe(false);
    expect(db.authEmailRequest.createMany).not.toHaveBeenCalled();
  });

  it("refuses once the IP is at its limit", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("signin-ip:") ? signInPerIp.limit : 0),
    );
    expect(await allowSignIn("a@b.com", "1.2.3.4")).toBe(false);
  });

  it("does not share counters with the auth-email throttle", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("email:") || where.key.startsWith("ip:") ? 1000 : 0),
    );
    expect(await allowSignIn("a@b.com", "1.2.3.4")).toBe(true);
  });

  it("prunes rows older than the longest window", async () => {
    db.authEmailRequest.count.mockResolvedValue(0);
    const before = Date.now();
    await allowSignIn("a@b.com", null);
    const lt = db.authEmailRequest.deleteMany.mock.calls[0][0].where.createdAt.lt.getTime();
    expect(before - lt).toBeGreaterThanOrEqual(60 * 60 * 1000 - 5);
    // No IP known: the email alone is counted.
    expect(db.authEmailRequest.createMany.mock.calls[0][0].data).toHaveLength(1);
  });
});

describe("clearSignInFailures", () => {
  it("deletes only that email's sign-in rows", async () => {
    await clearSignInFailures(" ADA@example.com");
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledWith({
      where: { key: `signin-email:${hashToken("ada@example.com")}` },
    });
  });
});

describe("allowSignUp", () => {
  it("allows and records per IP", async () => {
    db.authEmailRequest.count.mockResolvedValue(0);
    expect(await allowSignUp("203.0.113.9")).toBe(true);
    expect(db.authEmailRequest.createMany.mock.calls[0][0].data).toEqual([{ key: `signup-ip:${hashToken("203.0.113.9")}` }]);
  });

  it("refuses at the limit", async () => {
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.signUpPerIp.limit);
    expect(await allowSignUp("203.0.113.9")).toBe(false);
    expect(db.authEmailRequest.createMany).not.toHaveBeenCalled();
  });

  it("allows without touching the table when the IP is unknown", async () => {
    expect(await allowSignUp(null)).toBe(true);
    expect(db.authEmailRequest.count).not.toHaveBeenCalled();
  });
});
