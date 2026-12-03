import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A fake of the one SQL statement findUserByEmail runs: rows whose lower(email) equals lower($1),
 * password rows first, then oldest, limit 1. The real statement's text is asserted separately.
 */
const fake = vi.hoisted(() => {
  type Row = { id: string; name: string; email: string; image: string | null; hashedPassword: string | null; createdAt: number };
  const state = { table: [] as Row[] };
  const queryRaw = vi.fn(async (_sql: TemplateStringsArray, email: string) => {
    const hits = state.table
      .filter((r) => r.email.toLowerCase() === email.toLowerCase())
      .sort((a, b) => Number(a.hashedPassword === null) - Number(b.hashedPassword === null) || a.createdAt - b.createdAt);
    return hits.slice(0, 1).map(({ createdAt: _c, ...rest }) => rest);
  });
  return { state, queryRaw };
});
vi.mock("@/lib/db", () => ({ default: { $queryRaw: fake.queryRaw } }));

import { findUserByEmail } from "./findUserByEmail";

const at = (id: string, email: string, hashedPassword: string | null, createdAt: number) => ({
  id, name: id, email, image: null, hashedPassword, createdAt,
});

beforeEach(() => {
  fake.queryRaw.mockClear();
  fake.state.table = [];
});

describe("findUserByEmail", () => {
  it("runs exactly one statement: lower() on both sides (no LIKE wildcards), password rows first, then oldest", async () => {
    await findUserByEmail(" bob@x.com ");
    expect(fake.queryRaw).toHaveBeenCalledTimes(1);
    const [strings, value] = fake.queryRaw.mock.calls[0];
    const sql = strings.join("?").replace(/\s+/g, " ");
    expect(sql).toContain('WHERE lower("email") = lower(?)');
    expect(sql).toContain('ORDER BY ("hashedPassword" IS NULL), "createdAt" ASC LIMIT 1');
    expect(sql).not.toMatch(/LIKE/i);
    expect(value).toBe("bob@x.com");
  });

  it("finds a legacy mixed-case row from a lowercase email", async () => {
    fake.state.table = [at("legacy", "Bob@x.com", "h", 1)];
    expect((await findUserByEmail("bob@x.com"))?.id).toBe("legacy");
  });

  it("resolves both casings to the same row when case-variant duplicates exist", async () => {
    fake.state.table = [at("oauth-oldest", "BOB@x.com", null, 0), at("upper", "Bob@x.com", "h1", 1), at("lower", "bob@x.com", "h2", 2)];
    expect((await findUserByEmail("bob@x.com"))?.id).toBe("upper");
    expect((await findUserByEmail("Bob@x.com"))?.id).toBe("upper");
  });

  it("returns null when no account matches, still after one query", async () => {
    expect(await findUserByEmail("nobody@x.com")).toBeNull();
    expect(fake.queryRaw).toHaveBeenCalledTimes(1);
  });
});
