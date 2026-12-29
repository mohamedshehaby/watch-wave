import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  db: {
    userPreferences: { findMany: vi.fn(), updateMany: vi.fn() },
    episodeNotice: { findMany: vi.fn(), createMany: vi.fn() },
  },
  sendEmail: vi.fn(),
  followedShowIds: vi.fn(),
  watchedAmong: vi.fn(),
  getDetailsSettled: vi.fn(),
  timingSafeEqual: vi.fn(),
  realTimingSafeEqual: undefined as unknown as typeof import("node:crypto").timingSafeEqual,
}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: m.db }));
vi.mock("@/lib/email", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/queries/followedShows", () => ({ followedShowIds: m.followedShowIds, watchedAmong: m.watchedAmong }));
vi.mock("@/lib/tmdb/details", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tmdb/details")>()),
  getDetailsSettled: m.getDetailsSettled,
}));
// The real comparison, watched: the secret must go through it, never through `===`.
vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  m.realTimingSafeEqual = actual.timingSafeEqual;
  return { ...actual, default: { ...actual, timingSafeEqual: m.timingSafeEqual }, timingSafeEqual: m.timingSafeEqual };
});

import * as route from "./route";

const SECRET = "a-fake-cron-secret-for-tests";
const get = (authorization?: string) =>
  route.GET(new Request("http://localhost/api/cron/new-episodes", { headers: authorization === undefined ? {} : { authorization } }));
// Everything the job could touch after the guards: the database, TMDB and the email API.
const work = () => [
  m.db.userPreferences.findMany, m.db.userPreferences.updateMany, m.db.episodeNotice.findMany, m.db.episodeNotice.createMany,
  m.followedShowIds, m.watchedAmong, m.getDetailsSettled, m.sendEmail,
];
const expectNoWork = () => expect(work().flatMap((f) => f.mock.calls)).toEqual([]);
const answer = async (res: Response) => ({ status: res.status, body: await res.json(), cache: res.headers.get("cache-control") });

beforeEach(() => {
  for (const f of work()) f.mockReset();
  // Set again for every test: restoreAllMocks (below) takes a vi.fn()'s implementation away.
  m.timingSafeEqual.mockReset().mockImplementation(m.realTimingSafeEqual);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T10:20:00Z"));
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("RESEND_API_KEY", "re_fake_key_for_tests");
  vi.stubEnv("NEXTAUTH_SECRET", "test-secret");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example");
  m.db.userPreferences.findMany.mockResolvedValue([{ userId: "cku1p2x3y0000abcd1234efgh", language: null, user: { email: "ada@example.com" } }]);
  m.db.userPreferences.updateMany.mockResolvedValue({ count: 1 });
  m.db.episodeNotice.findMany.mockResolvedValue([]);
  m.db.episodeNotice.createMany.mockResolvedValue({ count: 1 });
  m.followedShowIds.mockResolvedValue([1]);
  m.watchedAmong.mockResolvedValue([]);
  m.sendEmail.mockResolvedValue(true);
  m.getDetailsSettled.mockResolvedValue([
    {
      row: { mediaType: "tv", tmdbId: 1 },
      media: {
        mediaType: "tv", id: 1, title: "Alpha Show", posterPath: null, nextEpisode: null,
        lastEpisode: { seasonNumber: 2, episodeNumber: 3, name: "A Name", airDate: "2026-12-10", stillPath: null },
      },
    },
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/cron/new-episodes: the guards, in order", () => {
  it.each([[undefined], [""]])("1. answers 503 while CRON_SECRET is %j, whatever the caller sends", async (value) => {
    if (value === undefined) vi.stubEnv("CRON_SECRET", undefined as unknown as string);
    else vi.stubEnv("CRON_SECRET", value);
    for (const header of [undefined, "Bearer ", "Bearer undefined", `Bearer ${SECRET}`]) {
      expect(await answer(await get(header))).toEqual({ status: 503, body: { error: "cronOff" }, cache: "no-store" });
    }
    expectNoWork();
  });

  it.each([
    ["no header", undefined],
    ["an empty header", ""],
    ["another secret", "Bearer another-fake-cron-secret-1234"],
    ["the secret without Bearer", SECRET],
    ["a lower-case scheme", `bearer ${SECRET}`],
    ["a second space", `Bearer  ${SECRET}`],
    ["the secret cut short", `Bearer ${SECRET.slice(0, -1)}`],
    ["the secret with one more character", `Bearer ${SECRET}x`],
    ["Basic credentials", `Basic ${Buffer.from(`cron:${SECRET}`).toString("base64")}`],
  ])("2. answers 401 for %s, and does nothing", async (_label, header) => {
    expect(await answer(await get(header))).toEqual({ status: 401, body: { error: "unauthorized" }, cache: "no-store" });
    // Refused by the comparison itself, not by a stub that answers nothing.
    expect(m.timingSafeEqual.mock.results).toEqual([{ type: "return", value: false }]);
    expectNoWork();
  });

  it("2. compares the header in constant time, as two digests of equal length", async () => {
    await get("Bearer short");
    await get(`Bearer ${SECRET}`);
    expect(m.timingSafeEqual.mock.results.map((r) => r.value)).toEqual([false, true]);
    for (const [given, expected] of m.timingSafeEqual.mock.calls) {
      expect(given).toHaveLength(32);
      expect(expected).toHaveLength(32);
    }
    // Never a plain string comparison of the secret.
    const source = readFileSync(path.join(process.cwd(), "src/app/api/cron/new-episodes/route.ts"), "utf8");
    expect(source).not.toMatch(/[!=]==\s*`Bearer/);
  });

  it("2 before 3: a caller without the secret cannot learn whether email is set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await get("Bearer wrong")).status).toBe(401);
    expect((await get()).status).toBe(401);
  });

  it.each([[undefined], [""]])("3. answers 200 { skipped } while RESEND_API_KEY is %j, before any database, TMDB or email work", async (value) => {
    if (value === undefined) vi.stubEnv("RESEND_API_KEY", undefined as unknown as string);
    else vi.stubEnv("RESEND_API_KEY", value);
    expect(await answer(await get(`Bearer ${SECRET}`))).toEqual({ status: 200, body: { skipped: "email off" }, cache: "no-store" });
    expectNoWork();
  });

  it("answers 503 with no secret to sign the unsubscribe links with, and does nothing", async () => {
    vi.stubEnv("NEXTAUTH_SECRET", "");
    expect(await answer(await get(`Bearer ${SECRET}`))).toEqual({ status: 503, body: { error: "notConfigured" }, cache: "no-store" });
    expectNoWork();
  });
});

describe("GET /api/cron/new-episodes: the run", () => {
  it("runs the job for the exact bearer and answers its counts, never an id or an address", async () => {
    const res = await answer(await get(`Bearer ${SECRET}`));
    expect(res).toEqual({ status: 200, body: { checked: 1, sent: 1, failed: 0 }, cache: "no-store" });
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    expect(m.sendEmail.mock.calls[0][0]).toMatchObject({ to: "ada@example.com", subject: "A new episode of a series you follow has aired" });
    expect(m.db.episodeNotice.createMany).toHaveBeenCalledWith({
      data: [{ userId: "cku1p2x3y0000abcd1234efgh", showId: 1, seasonNumber: 2, episodeNumber: 3 }],
      skipDuplicates: true,
    });
  });

  it("answers 200 with a failed count when the email API refuses, and records nothing", async () => {
    m.sendEmail.mockResolvedValue(false);
    expect(await answer(await get(`Bearer ${SECRET}`))).toEqual({ status: 200, body: { checked: 1, sent: 0, failed: 1 }, cache: "no-store" });
    expect(m.db.episodeNotice.createMany).not.toHaveBeenCalled();
  });

  it("answers a bare 500 when the run itself throws, logging the error's name and code only", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.db.userPreferences.findMany.mockRejectedValue(Object.assign(new Error("connection to db.example failed for ada@example.com"), { code: "P1001" }));
    expect(await answer(await get(`Bearer ${SECRET}`))).toEqual({ status: 500, body: { error: "internal" }, cache: "no-store" });
    expect(err).toHaveBeenCalledWith("new-episode run failed", { name: "Error", code: "P1001" });
    expect(JSON.stringify(err.mock.calls)).not.toContain("example");
    expect(m.sendEmail).not.toHaveBeenCalled();
  });
});

describe("the route and its schedule", () => {
  it("is a Node function, never cached, with the Hobby plan's 60 s ceiling, answering GET only", () => {
    expect(route.runtime).toBe("nodejs");
    expect(route.dynamic).toBe("force-dynamic");
    expect(route.maxDuration).toBe(60);
    expect(Object.keys(route).filter((name) => /^[A-Z]+$/.test(name))).toEqual(["GET"]);
  });

  it("is called once a day by vercel.json, by one scheduler only, at a path that exists and is never redirected", () => {
    const config = JSON.parse(readFileSync(path.join(process.cwd(), "vercel.json"), "utf8"));
    // `crons` and `schedules` together would call the route twice a day.
    expect(Object.keys(config).sort()).toEqual(["$schema", "crons"]);
    expect(config.crons).toEqual([{ path: "/api/cron/new-episodes", schedule: "0 10 * * *" }]);
    const [{ path: target, schedule }] = config.crons as { path: string; schedule: string }[];
    // Hobby refuses a deployment whose cron runs more than once a day: a fixed minute and hour, every day.
    expect(schedule).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/);
    // Vercel's cron does not follow redirects, and this path must stay outside the locale rewrite (/api).
    expect(target.endsWith("/")).toBe(false);
    expect(existsSync(path.join(process.cwd(), "src/app", `${target}/route.ts`))).toBe(true);
  });
});
