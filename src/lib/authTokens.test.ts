import { beforeEach, describe, expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({
  db: {
    authToken: { deleteMany: vi.fn(), create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    authEmailRequest: { deleteMany: vi.fn(), count: vi.fn(), createManyAndReturn: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/db", () => ({ default: db }));

import {
  allowAuthEmail,
  allowEpisodeWrite,
  allowExport,
  allowImportBatch,
  allowPasswordChange,
  allowPasswordNotice,
  allowSignIn,
  allowSignUp,
  allowTunerLease,
  AUTH_LIMITS,
  clearSignInFailures,
  ipBucket,
  pruneThrottle,
  PRUNE_ONE_IN,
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
  // Never prune by chance mid-test; pruneThrottle is tested with an injected RNG.
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  // Insert-first: hand back one id per inserted row.
  db.authEmailRequest.createManyAndReturn.mockImplementation(({ data }) =>
    Promise.resolve(data.map((_: unknown, i: number) => ({ id: `r${i}` }))),
  );
});

const inserted = () => db.authEmailRequest.createManyAndReturn.mock.calls[0]?.[0].data;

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
    db.authEmailRequest.count.mockResolvedValue(1);
    expect(await allowAuthEmail({ email: "Ada@Example.com", ip: "203.0.113.9" })).toBe(true);
    expect(inserted()).toEqual([{ key: `email:${hashToken("ada@example.com")}` }, { key: `ip:${hashToken("203.0.113.9")}` }]);
    expect(JSON.stringify(db.authEmailRequest.createManyAndReturn.mock.calls)).not.toMatch(/ada|203\.0/i);
  });

  it("refuses once the email is over its hourly limit (the count includes this request)", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("email:") ? EMAIL_LIMIT_PER_HOUR + 1 : 1),
    );
    expect(await allowAuthEmail({ email: "a@b.com", ip: "1.2.3.4" })).toBe(false);
  });

  it("allows the request that reaches exactly the limit", async () => {
    db.authEmailRequest.count.mockResolvedValue(EMAIL_LIMIT_PER_HOUR);
    expect(await allowAuthEmail({ email: "a@b.com", ip: null })).toBe(true);
  });

  it("refuses once the IP is over its hourly limit", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("ip:") ? IP_LIMIT_PER_HOUR + 1 : 1),
    );
    expect(await allowAuthEmail({ email: "a@b.com", ip: "1.2.3.4" })).toBe(false);
  });

  it("counts only the last hour, and only the email when no IP is known", async () => {
    db.authEmailRequest.count.mockResolvedValue(1);
    const before = Date.now();
    await allowAuthEmail({ email: "a@b.com", ip: null });
    const since = db.authEmailRequest.count.mock.calls[0][0].where.createdAt.gt.getTime();
    expect(before - since).toBeGreaterThanOrEqual(60 * 60 * 1000 - 5);
    expect(db.authEmailRequest.count).toHaveBeenCalledTimes(1);
    expect(inserted()).toHaveLength(1);
  });
});

describe("auth limits", () => {
  it("keeps every window within the one-hour retention the pruning uses", () => {
    for (const { windowMs } of Object.values(AUTH_LIMITS)) expect(windowMs).toBeLessThanOrEqual(60 * 60 * 1000);
  });
});

describe("throttle is insert-first (no burst bypass)", () => {
  it("inserts this request's rows before counting", async () => {
    db.authEmailRequest.count.mockResolvedValue(1);
    await allowSignIn("a@b.com", "1.2.3.4");
    const insertedAt = db.authEmailRequest.createManyAndReturn.mock.invocationCallOrder[0];
    for (const order of db.authEmailRequest.count.mock.invocationCallOrder) expect(insertedAt).toBeLessThan(order);
    expect(db.authEmailRequest.createManyAndReturn.mock.calls[0][0].select).toEqual({ id: true });
  });

  it("over the limit: deletes exactly the rows it inserted, by id, and refuses", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("signin-ip:") ? AUTH_LIMITS.signInPerIp.limit + 1 : 1),
    );
    expect(await allowSignIn("a@b.com", "1.2.3.4")).toBe(false);
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledTimes(1);
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["r0", "r1"] } } });
  });

  it("under the limit: keeps its rows", async () => {
    db.authEmailRequest.count.mockResolvedValue(1);
    expect(await allowSignIn("a@b.com", "1.2.3.4")).toBe(true);
    expect(db.authEmailRequest.deleteMany).not.toHaveBeenCalled();
  });

  it("a parallel burst cannot all pass: once the rows exist, every caller sees them", async () => {
    // Simulate the table: each request inserts, then counts every row so far.
    let rows = 0;
    db.authEmailRequest.createManyAndReturn.mockImplementation(async ({ data }) => {
      rows += 1;
      return data.map((_: unknown, i: number) => ({ id: `r${rows}-${i}` }));
    });
    db.authEmailRequest.count.mockImplementation(async () => rows);
    db.authEmailRequest.deleteMany.mockResolvedValue({ count: 1 });
    const results = await Promise.all(Array.from({ length: 50 }, () => allowSignIn("a@b.com", null)));
    expect(results.filter(Boolean).length).toBeLessThanOrEqual(AUTH_LIMITS.signInPerEmail.limit);
  });
});

describe("pruneThrottle", () => {
  it(`deletes rows older than the longest window about 1 in ${PRUNE_ONE_IN} calls`, async () => {
    const before = Date.now();
    await pruneThrottle(() => 0);
    const lt = db.authEmailRequest.deleteMany.mock.calls[0][0].where.createdAt.lt.getTime();
    expect(before - lt).toBeGreaterThanOrEqual(60 * 60 * 1000 - 5);
    expect(before - lt).toBeLessThan(60 * 60 * 1000 + 5000);
  });

  it("does nothing on the other calls", async () => {
    await pruneThrottle(() => 1 / PRUNE_ONE_IN);
    await pruneThrottle(() => 0.99);
    expect(db.authEmailRequest.deleteMany).not.toHaveBeenCalled();
  });

  it("is about 1 in 50", () => expect(PRUNE_ONE_IN).toBe(50));
});

describe("ipBucket", () => {
  it.each([
    ["203.0.113.9", "203.0.113.9"],
    [" 203.0.113.9 ", "203.0.113.9"],
    ["::ffff:203.0.113.9", "203.0.113.9"],
    ["::FFFF:203.0.113.9", "203.0.113.9"],
    ["2001:db8:85a3:1234:5678:8a2e:370:7334", "2001:db8:85a3:1234::/64"],
    ["2001:0DB8:85a3:1234:ffff::1", "2001:db8:85a3:1234::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["2001:db8:0:0:9::", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["::", "0:0:0:0::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
    ["64:ff9b::203.0.113.9", "64:ff9b:0:0::/64"],
  ])("%s -> %s", (ip, want) => expect(ipBucket(ip)).toBe(want));

  it("puts two addresses of one /64 in the same bucket and different /64s apart", () => {
    expect(ipBucket("2001:db8:1:2::a")).toBe(ipBucket("2001:db8:1:2:ffff:ffff:ffff:ffff"));
    expect(ipBucket("2001:db8:1:2::a")).not.toBe(ipBucket("2001:db8:1:3::a"));
  });

  it("leaves something unparseable as it is", () => {
    expect(ipBucket("not-an-ip")).toBe("not-an-ip");
    expect(ipBucket("1::2::3")).toBe("1::2::3");
  });
});

describe("allowSignIn", () => {
  const { signInPerEmail, signInPerIp } = AUTH_LIMITS;

  it("records the attempt per email and per IP, under purpose-prefixed hashed keys", async () => {
    db.authEmailRequest.count.mockResolvedValue(1);
    expect(await allowSignIn("Ada@Example.com ", "203.0.113.9")).toBe(true);
    expect(inserted()).toEqual([
      { key: `signin-email:${hashToken("ada@example.com")}` },
      { key: `signin-ip:${hashToken("203.0.113.9")}` },
    ]);
    expect(JSON.stringify(db.authEmailRequest.createManyAndReturn.mock.calls)).not.toMatch(/ada|203\.0/i);
  });

  it("keys an IPv6 client by its /64", async () => {
    db.authEmailRequest.count.mockResolvedValue(1);
    await allowSignIn("a@b.com", "2001:db8:1:2::abcd");
    expect(inserted()[1]).toEqual({ key: `signin-ip:${hashToken("2001:db8:1:2::/64")}` });
  });

  it("counts each key over its own window", async () => {
    db.authEmailRequest.count.mockResolvedValue(1);
    const before = Date.now();
    await allowSignIn("a@b.com", "1.2.3.4");
    for (const [{ where }] of db.authEmailRequest.count.mock.calls) {
      const window = where.key.startsWith("signin-email:") ? signInPerEmail.windowMs : signInPerIp.windowMs;
      expect(before - where.createdAt.gt.getTime()).toBeGreaterThanOrEqual(window - 5);
      expect(before - where.createdAt.gt.getTime()).toBeLessThan(window + 5000);
    }
  });

  it("refuses once the email is over its limit", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("signin-email:") ? signInPerEmail.limit + 1 : 1),
    );
    expect(await allowSignIn("a@b.com", "1.2.3.4")).toBe(false);
  });

  it("does not share counters with the auth-email throttle", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key.startsWith("email:") || where.key.startsWith("ip:") ? 1000 : 1),
    );
    expect(await allowSignIn("a@b.com", "1.2.3.4")).toBe(true);
  });

  it("counts only the email when no IP is known", async () => {
    db.authEmailRequest.count.mockResolvedValue(1);
    await allowSignIn("a@b.com", null);
    expect(inserted()).toHaveLength(1);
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
    db.authEmailRequest.count.mockResolvedValue(1);
    expect(await allowSignUp("203.0.113.9")).toBe(true);
    expect(inserted()).toEqual([{ key: `signup-ip:${hashToken("203.0.113.9")}` }]);
  });

  it("refuses over the limit and removes its own row", async () => {
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.signUpPerIp.limit + 1);
    expect(await allowSignUp("203.0.113.9")).toBe(false);
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["r0"] } } });
  });

  it("allows without touching the table when the IP is unknown", async () => {
    expect(await allowSignUp(null)).toBe(true);
    expect(db.authEmailRequest.createManyAndReturn).not.toHaveBeenCalled();
  });
});

describe("allowImportBatch / allowExport", () => {
  it("counts import batches per user, 150 an hour, under a hashed user key", async () => {
    expect(AUTH_LIMITS.importPerUser).toEqual({ limit: 150, windowMs: 60 * 60 * 1000 });
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.importPerUser.limit);
    expect(await allowImportBatch("user_1")).toBe(true);
    expect(inserted()).toEqual([{ key: `import-user:${hashToken("user_1")}` }]);
    expect(JSON.stringify(db.authEmailRequest.createManyAndReturn.mock.calls)).not.toContain("user_1");
    const since = db.authEmailRequest.count.mock.calls[0][0].where.createdAt.gt.getTime();
    expect(Date.now() - since).toBeGreaterThanOrEqual(60 * 60 * 1000 - 5);
  });

  it("refuses the 151st batch and removes its own row", async () => {
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.importPerUser.limit + 1);
    expect(await allowImportBatch("user_1")).toBe(false);
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["r0"] } } });
  });

  it("counts exports per user, 20 an hour, separately from imports", async () => {
    expect(AUTH_LIMITS.exportPerUser).toEqual({ limit: 20, windowMs: 60 * 60 * 1000 });
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.exportPerUser.limit + 1);
    expect(await allowExport("user_1")).toBe(false);
    expect(inserted()).toEqual([{ key: `export-user:${hashToken("user_1")}` }]);
  });

  it("counts password changes per user, 10 an hour, under its own hashed key", async () => {
    expect(AUTH_LIMITS.passwordPerUser).toEqual({ limit: 10, windowMs: 60 * 60 * 1000 });
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.passwordPerUser.limit);
    expect(await allowPasswordChange("user_1")).toBe(true);
    expect(inserted()).toEqual([{ key: `password-user:${hashToken("user_1")}` }]);
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.passwordPerUser.limit + 1);
    expect(await allowPasswordChange("user_1")).toBe(false);
  });

  it("fails closed: a throttle database error throws", async () => {
    db.authEmailRequest.createManyAndReturn.mockRejectedValue(new Error("db down"));
    await expect(allowImportBatch("user_1")).rejects.toThrow("db down");
    await expect(allowExport("user_1")).rejects.toThrow("db down");
  });
});

describe("allowTunerLease", () => {
  const userKey = `tuner-user:${hashToken("user_1")}`;
  const counted = () => db.authEmailRequest.count.mock.calls.map(([args]) => args.where.key);

  it("counts a lease under the user's key and under the whole site's, within the retention window", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key === userKey ? AUTH_LIMITS.tunerLeasePerUser.limit : AUTH_LIMITS.tunerLeaseGlobal.limit),
    );
    expect(await allowTunerLease("user_1")).toBe(true);
    // One insert for both rows: the site-wide key names nobody, so it is the same for every account.
    expect(db.authEmailRequest.createManyAndReturn).toHaveBeenCalledTimes(1);
    expect(db.authEmailRequest.createManyAndReturn).toHaveBeenCalledWith({ data: [{ key: userKey }, { key: "tuner-all" }], select: { id: true } });
    expect(counted()).toEqual([userKey, "tuner-all"]);
    expect(db.authEmailRequest.deleteMany).not.toHaveBeenCalled();
    expect(AUTH_LIMITS.tunerLeasePerUser.windowMs).toBeLessThanOrEqual(60 * 60 * 1000);
    expect(AUTH_LIMITS.tunerLeaseGlobal.windowMs).toBeLessThanOrEqual(60 * 60 * 1000);

    await allowTunerLease("user_2");
    expect(db.authEmailRequest.createManyAndReturn.mock.calls[1][0].data).toEqual([{ key: `tuner-user:${hashToken("user_2")}` }, { key: "tuner-all" }]);
  });

  it("refuses past the user's limit and takes both of its rows back, so the site's count is not charged", async () => {
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.tunerLeasePerUser.limit + 1);
    expect(await allowTunerLease("user_1")).toBe(false);
    expect(counted()).toEqual([userKey]); // refused before the site-wide count is read
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledTimes(1);
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["r0", "r1"] } } });
  });

  it("refuses a user under their own limit once the whole site is past its ceiling", async () => {
    db.authEmailRequest.count.mockImplementation(({ where }) =>
      Promise.resolve(where.key === userKey ? 1 : AUTH_LIMITS.tunerLeaseGlobal.limit + 1),
    );
    expect(await allowTunerLease("user_1")).toBe(false);
    expect(counted()).toEqual([userKey, "tuner-all"]);
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["r0", "r1"] } } });
  });

  it("sizes the site's ceiling in whole users and whole streams", async () => {
    const { TUNER_LIMITS } = await vi.importActual<typeof import("./tunerLimits")>("./tunerLimits");
    const { limit } = AUTH_LIMITS.tunerLeaseGlobal;
    expect(limit).toBe(4 * AUTH_LIMITS.tunerLeasePerUser.limit); // four accounts at their own limit
    expect(limit * TUNER_LIMITS.lease).toBe(72_000); // relay requests an hour, 20 a second
    expect((limit * TUNER_LIMITS.lease) / (120 * 60)).toBe(10); // live HLS streams with separate audio at 2 s segments
  });

  it("throws on a database error, so the relay fails closed", async () => {
    db.authEmailRequest.createManyAndReturn.mockRejectedValue(new Error("db down"));
    await expect(allowTunerLease("user_1")).rejects.toThrow("db down");
  });
});

describe("allowEpisodeWrite / allowPasswordNotice", () => {
  it("counts episode writes per user, 600 an hour, under their own hashed key", async () => {
    expect(AUTH_LIMITS.episodesPerUser).toEqual({ limit: 600, windowMs: 60 * 60 * 1000 });
    db.authEmailRequest.count.mockResolvedValue(600);
    expect(await allowEpisodeWrite("user_1")).toBe(true);
    const key = `episodes-user:${hashToken("user_1")}`;
    expect(db.authEmailRequest.createManyAndReturn).toHaveBeenCalledWith({ data: [{ key }], select: { id: true } });
    expect(db.authEmailRequest.count.mock.calls[0][0].where.key).toBe(key);

    db.authEmailRequest.count.mockResolvedValue(601);
    expect(await allowEpisodeWrite("user_1")).toBe(false);
    expect(db.authEmailRequest.deleteMany).toHaveBeenCalledTimes(1);
  });

  it("throws on a database error, so an episode write fails closed", async () => {
    db.authEmailRequest.createManyAndReturn.mockRejectedValue(new Error("db down"));
    await expect(allowEpisodeWrite("user_1")).rejects.toThrow("db down");
  });

  it("counts password notices per address on a key of their own, apart from the reset-email budget", async () => {
    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.passwordNoticePerEmail.limit);
    expect(await allowPasswordNotice(" Ada@Example.com ")).toBe(true);
    const key = `notice-email:${hashToken("ada@example.com")}`;
    expect(db.authEmailRequest.createManyAndReturn).toHaveBeenCalledWith({ data: [{ key }], select: { id: true } });
    expect(key).not.toBe(`email:${hashToken("ada@example.com")}`);
    expect(AUTH_LIMITS.passwordNoticePerEmail.windowMs).toBeLessThanOrEqual(60 * 60 * 1000);

    db.authEmailRequest.count.mockResolvedValue(AUTH_LIMITS.passwordNoticePerEmail.limit + 1);
    expect(await allowPasswordNotice("ada@example.com")).toBe(false);
  });
});
