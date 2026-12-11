import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUserId, queryRaw, watchStatus, episodeWatch } = vi.hoisted(() => ({
  mockUserId: vi.fn(),
  queryRaw: vi.fn(),
  watchStatus: { aggregate: vi.fn() },
  episodeWatch: { aggregate: vi.fn() },
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockUserId }));
vi.mock("@/lib/db", () => ({ default: { $queryRaw: queryRaw, watchStatus, episodeWatch } }));

import { getHistoryPage } from "@/lib/actions/history";

/** Flattens Prisma.sql fragments nested in a tagged-template call into its text and its bound values. */
type Sql = { strings: string[]; values: unknown[] };
const isSql = (v: unknown): v is Sql => typeof v === "object" && v !== null && "strings" in v && "values" in v;
function flatten(strings: readonly string[], values: unknown[]): { text: string; values: unknown[] } {
  let text = strings[0];
  const out: unknown[] = [];
  values.forEach((value, i) => {
    if (isSql(value)) {
      const inner = flatten(value.strings, value.values);
      text += inner.text;
      out.push(...inner.values);
    } else {
      text += "?";
      out.push(value);
    }
    text += strings[i + 1];
  });
  return { text, values: out };
}
const calls = () => queryRaw.mock.calls.map(([strings, ...values]) => flatten(strings, values));

const counts = [
  { day: "2026-12-10", titles: 1, shows: 1 },
  { day: "2026-12-08", titles: 2, shows: 0 },
];
const titles = [{ day: "2026-12-10", mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: null, at: new Date() }];
const shows = [{ day: "2026-12-10", showId: 1399, episodes: 10, seasons: 1, season: 1, first: 1, last: 10, at: new Date() }];

beforeEach(() => {
  vi.resetAllMocks();
  mockUserId.mockResolvedValue("u1");
  queryRaw
    .mockResolvedValueOnce(counts)
    .mockResolvedValueOnce([{ total: 12 }])
    .mockResolvedValueOnce(titles)
    .mockResolvedValueOnce(shows);
  watchStatus.aggregate.mockResolvedValue({ _min: { updatedAt: new Date("2025-03-01T00:00:00Z") } });
  episodeWatch.aggregate.mockResolvedValue({ _min: { watchedAt: new Date("2024-12-31T23:59:59Z") } });
});

describe("getHistoryPage", () => {
  it("answers empty signed out without querying", async () => {
    mockUserId.mockResolvedValue(null);
    expect(await getHistoryPage(1, "all")).toEqual({ counts: [], titles: [], shows: [], totalDays: 0, oldest: null });
    expect(queryRaw).not.toHaveBeenCalled();
    expect(watchStatus.aggregate).not.toHaveBeenCalled();
  });

  it("rejects a year outside the schema before reading the session", async () => {
    await expect(getHistoryPage(1, 1999)).rejects.toThrow();
    // 9999 would ask Postgres for the date 10000-01-01.
    await expect(getHistoryPage(1, 9999)).rejects.toThrow();
    await expect(getHistoryPage(1, "2026" as never)).rejects.toThrow();
    expect(mockUserId).not.toHaveBeenCalled();
  });

  it("reads the page's days, then only rows inside those days, every query scoped by the user", async () => {
    expect(await getHistoryPage(3, 2026)).toEqual({ counts, titles, shows, totalDays: 12, oldest: 2024 });
    const [days, total, titleRows, showRows] = calls();
    expect(queryRaw).toHaveBeenCalledTimes(4);

    // Step 1: ten days from the third page of the year, and the year's day count.
    expect(days.text).toContain("LIMIT ?::bigint OFFSET ?::bigint");
    expect(days.values).toEqual(["u1", "2026-01-01", "2027-01-01", "u1", "2026-01-01", "2027-01-01", 10, 20]);
    expect(total.values).toEqual(["u1", "2026-01-01", "2027-01-01", "u1", "2026-01-01", "2027-01-01"]);

    expect(days.text).toContain('GROUP BY "d" ORDER BY "d" DESC');
    expect(days.text).toContain('count(DISTINCT "showId")');
    expect(days.text).toContain("UNION ALL");
    expect(total.text).toMatch(/\bUNION\b(?! ALL)/);

    // Step 2: the oldest and newest day of the page bound both reads, and each day is capped at 20 rows.
    expect(titleRows.text).toContain('"status" = \'WATCHED\'');
    expect(titleRows.text).toContain('"rn" <= ?');
    expect(titleRows.text).toContain('PARTITION BY "updatedAt"::date ORDER BY "updatedAt" DESC, "id" DESC');
    expect(titleRows.text).toContain('"updatedAt" >= ?::date AND "updatedAt" < ?::date + 1');
    expect(showRows.text).toContain('PARTITION BY "day" ORDER BY "at" DESC, "showId"');
    expect(showRows.text).toContain('"watchedAt" >= ?::date AND "watchedAt" < ?::date + 1');
    expect(showRows.text).toContain('"rn" <= ?');
    expect(titleRows.values).toEqual(["u1", "2026-12-08", "2026-12-10", 20]);
    expect(showRows.text).toContain('GROUP BY "showId", "watchedAt"::date');
    expect(showRows.values).toEqual(["u1", "2026-12-08", "2026-12-10", 20]);

    expect(watchStatus.aggregate).toHaveBeenCalledWith({
      where: { userId: "u1", status: "WATCHED" },
      _min: { updatedAt: true },
    });
    expect(episodeWatch.aggregate).toHaveBeenCalledWith({ where: { userId: "u1" }, _min: { watchedAt: true } });
  });

  it("skips step 2 on a page with no days, still reporting the totals for the redirect", async () => {
    queryRaw.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: 12 }]);
    expect(await getHistoryPage(9, "all")).toEqual({ counts: [], titles: [], shows: [], totalDays: 12, oldest: 2024 });
    expect(queryRaw).toHaveBeenCalledTimes(2);
  });

  it("reports no history at all as a null oldest year", async () => {
    queryRaw.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: 0 }]);
    watchStatus.aggregate.mockResolvedValue({ _min: { updatedAt: null } });
    episodeWatch.aggregate.mockResolvedValue({ _min: { watchedAt: null } });
    expect((await getHistoryPage(1, "all")).oldest).toBeNull();
  });

  it.each([
    [0, 0],
    [-5, 0],
    [1.5, 0],
    [Number.NaN, 0],
    [1e12, 99_990],
  ])("never trusts the page: %j becomes OFFSET %j", async (page, offset) => {
    await getHistoryPage(page, "all");
    expect(calls()[0].values.at(-1)).toBe(offset);
  });
});
