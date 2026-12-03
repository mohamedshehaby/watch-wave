import { describe, expect, it } from "vitest";
import { seedAllowed } from "../../scripts/visual/seed-guard.mjs";

const EP = "ep-fake-dev-12345678";
const POOLED = `postgresql://fakeuser:fakepass@${EP}-pooler.fake.example/db?sslmode=require`;
const DIRECT = `postgresql://fakeuser:fakepass@${EP}.fake.example/db?sslmode=require`;
const good = {
  NEON_BRANCH: "your-library-dev",
  NEON_DEV_ENDPOINT: EP,
  DATABASE_URL: POOLED,
  DATABASE_URL_UNPOOLED: DIRECT,
};
const refused = (env: Record<string, string | undefined>) => {
  const r = seedAllowed(env);
  expect(r.ok).toBe(false);
  return r as { ok: false; reason: string };
};

describe("seedAllowed", () => {
  it("accepts the happy path", () => {
    expect(seedAllowed(good)).toEqual({ ok: true });
  });
  it("accepts a plain (non-pooler) host for DATABASE_URL", () => {
    expect(seedAllowed({ ...good, DATABASE_URL: DIRECT })).toEqual({ ok: true });
  });
  it("refuses a missing or wrong branch label", () => {
    refused({ ...good, NEON_BRANCH: undefined });
    refused({ ...good, NEON_BRANCH: "production" });
  });
  it("refuses a missing or malformed endpoint marker", () => {
    refused({ ...good, NEON_DEV_ENDPOINT: undefined });
    refused({ ...good, NEON_DEV_ENDPOINT: "my-endpoint" });
    refused({ ...good, NEON_DEV_ENDPOINT: "ep-UPPER" });
  });
  it("refuses missing URLs", () => {
    refused({ ...good, DATABASE_URL: undefined });
    refused({ ...good, DATABASE_URL_UNPOOLED: "" });
  });
  it("refuses unparsable URLs", () => {
    refused({ ...good, DATABASE_URL: "not a url" });
    refused({ ...good, DATABASE_URL_UNPOOLED: "not a url" });
  });
  it("refuses an unpooled host on another endpoint", () => {
    refused({ ...good, DATABASE_URL_UNPOOLED: "postgresql://u:p@ep-other-99999999.fake.example/db" });
  });
  it("refuses a pooled host on another endpoint", () => {
    refused({ ...good, DATABASE_URL: "postgresql://u:p@ep-other-99999999-pooler.fake.example/db" });
  });
  it("refuses an endpoint-prefix lookalike host", () => {
    refused({ ...good, DATABASE_URL_UNPOOLED: `postgresql://u:p@${EP}9.fake.example/db` });
  });
  it("ignores the endpoint id in the password or query string", () => {
    const sneaky = `postgresql://u:${EP}@ep-other-99999999.fake.example/db?options=${EP}`;
    refused({ ...good, DATABASE_URL: sneaky });
    refused({ ...good, DATABASE_URL_UNPOOLED: sneaky });
  });
  it("never leaks URL parts into the reason", () => {
    const envs = [
      { ...good, DATABASE_URL: "postgresql://leakuser:leakpass@ep-other-99999999.leak.example/db" },
      { ...good, DATABASE_URL_UNPOOLED: "postgresql://leakuser:leakpass@ep-other-99999999.leak.example/db" },
      { ...good, DATABASE_URL: "leakuser:leakpass not a url" },
    ];
    for (const env of envs) {
      const { reason } = refused(env);
      for (const part of ["leakuser", "leakpass", "leak.example", "ep-other", "fake.example", EP]) {
        expect(reason).not.toContain(part);
      }
    }
  });
});
