import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const m = vi.hoisted(() => ({
  executeRaw: vi.fn(),
  tmdbFetch: vi.fn(),
  after: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ default: { $executeRaw: m.executeRaw } }));
vi.mock("@/lib/tmdb/client", async (original) => ({ ...(await original<typeof import("@/lib/tmdb/client")>()), tmdbFetch: m.tmdbFetch }));
vi.mock("next/server", () => ({ after: m.after }));

import { TmdbError } from "@/lib/tmdb/client";
import { rememberShownTitles, rememberTitleNames, saveTitleNames, storeTitleNames } from "@/lib/titleNames";

/** The statement and bound values of the one upsert, or null when nothing was written. */
const written = () => {
  if (!m.executeRaw.mock.calls.length) return null;
  expect(m.executeRaw).toHaveBeenCalledTimes(1);
  const [strings, ...values] = m.executeRaw.mock.calls[0] as [string[], ...Prisma.Sql[]];
  const sql = Prisma.sql(strings, ...values);
  return { text: sql.sql.replace(/\s+/g, " ").trim(), values: sql.values };
};
/** The upsert's rows, five values each minus the timestamp the database supplies. */
const rows = () => {
  const values = written()?.values ?? [];
  return Array.from({ length: values.length / 4 }, (_, i) => values.slice(i * 4, i * 4 + 4));
};
const ROW = "(?, ?::int, ?, ?, CURRENT_TIMESTAMP)";
const upsert = (count: number) =>
  `INSERT INTO "TitleName" ("mediaType", "tmdbId", "locale", "title", "updatedAt") VALUES ${Array(count).fill(ROW).join(",")} ` +
  'ON CONFLICT ("mediaType", "tmdbId", "locale") DO UPDATE SET "title" = EXCLUDED."title", "updatedAt" = EXCLUDED."updatedAt" ' +
  'WHERE "TitleName"."title" IS DISTINCT FROM EXCLUDED."title"';

const FIGHT = { mediaType: "movie", tmdbId: 550 };
const WIRE = { mediaType: "tv", tmdbId: 1438 };
/** TMDB as the two detail endpoints answer: a movie has `title`, a series `name`. */
const tmdb = (titles: Record<string, string>) =>
  m.tmdbFetch.mockImplementation(async (path: string, { language }: { language: string }) => {
    const title = titles[`${path} ${language}`];
    if (title === undefined) throw new TmdbError(404, `https://api.themoviedb.org/3${path}?language=${language}`);
    return path.startsWith("/movie/") ? { title } : { name: title };
  });

beforeEach(() => {
  vi.clearAllMocks();
  m.executeRaw.mockResolvedValue(1);
});

describe("saveTitleNames", () => {
  it("is one upsert that rewrites a row only when its text changed", async () => {
    await saveTitleNames([
      { ...FIGHT, locale: "en", title: "Fight Club" },
      { ...FIGHT, locale: "ar", title: "نادي القتال" },
    ]);
    expect(written()).toEqual({
      text: upsert(2),
      values: ["movie", 550, "ar", "نادي القتال", "movie", 550, "en", "Fight Club"],
    });
  });

  it("writes in key order whatever order the names came in, so two writers lock the rows in one order", async () => {
    await saveTitleNames([
      { ...WIRE, locale: "en", title: "The Wire" },
      { ...FIGHT, locale: "en", title: "Fight Club" },
      { mediaType: "movie", tmdbId: 13, locale: "en", title: "Forrest Gump" },
      { ...FIGHT, locale: "ar", title: "نادي القتال" },
    ]);
    expect(rows().map(([mediaType, tmdbId, locale]) => `${mediaType}:${tmdbId}:${locale}`)).toEqual([
      "movie:13:en", "movie:550:ar", "movie:550:en", "tv:1438:en",
    ]);
  });

  it("keeps the last name per title and language, trimmed and cut at 300 characters", async () => {
    await saveTitleNames([
      { ...FIGHT, locale: "en", title: "first" },
      { ...WIRE, locale: "en", title: `  ${"w".repeat(400)}  ` },
      { ...FIGHT, locale: "en", title: "last" },
    ]);
    expect(rows()).toEqual([
      ["movie", 550, "en", "last"],
      ["tv", 1438, "en", "w".repeat(300)],
    ]);
  });

  it("stores a well-formed title when the cut halves an emoji: a lone surrogate would fail the whole statement", async () => {
    await saveTitleNames([
      { ...FIGHT, locale: "en", title: `${"a".repeat(299)}\u{1F600} and more` },
      { ...WIRE, locale: "en", title: "The Wire" },
    ]);
    const [cut, whole] = rows();
    expect(cut).toEqual(["movie", 550, "en", `${"a".repeat(299)}\uFFFD`]);
    expect(String(cut[3]).isWellFormed()).toBe(true);
    expect(whole).toEqual(["tv", 1438, "en", "The Wire"]);
  });

  it("the backfill script makes the same cut (it runs when imported, so it cannot share this code)", () => {
    const script = readFileSync(path.join(process.cwd(), "scripts/backfill-title-names.mjs"), "utf8");
    const cut = ".trim().slice(0, TITLE_MAX).toWellFormed()";
    expect(script.includes(cut), `scripts/backfill-title-names.mjs must cut a title with ${cut}`).toBe(true);
  });

  it("writes nothing for a blank title, an unknown media type or an empty list", async () => {
    await saveTitleNames([]);
    await saveTitleNames([
      { ...FIGHT, locale: "en", title: "   " },
      { mediaType: "person", tmdbId: 287, locale: "en", title: "Brad Pitt" },
    ]);
    expect(written()).toBeNull();
  });
});

describe("storeTitleNames", () => {
  it("asks TMDB for both languages of each title, with the detail pages' own requests", async () => {
    tmdb({
      "/movie/550 en-US": "Fight Club",
      "/movie/550 ar-SA": "نادي القتال",
      "/tv/1438 en-US": "The Wire",
      "/tv/1438 ar-SA": "ذا واير",
    });
    await storeTitleNames([FIGHT, WIRE, FIGHT]);
    expect(m.tmdbFetch.mock.calls).toEqual([
      ["/movie/550", { language: "en-US" }],
      ["/movie/550", { language: "ar-SA" }],
      ["/tv/1438", { language: "en-US" }],
      ["/tv/1438", { language: "ar-SA" }],
    ]);
    expect(rows()).toEqual([
      ["movie", 550, "ar", "نادي القتال"],
      ["movie", 550, "en", "Fight Club"],
      ["tv", 1438, "ar", "ذا واير"],
      ["tv", 1438, "en", "The Wire"],
    ]);
  });

  it("does not fetch a name the caller already holds", async () => {
    tmdb({ "/movie/550 ar-SA": "نادي القتال" });
    await storeTitleNames([FIGHT], [{ ...FIGHT, locale: "en", title: "Fight Club" }]);
    expect(m.tmdbFetch.mock.calls).toEqual([["/movie/550", { language: "ar-SA" }]]);
    expect(rows()).toEqual([
      ["movie", 550, "ar", "نادي القتال"],
      ["movie", 550, "en", "Fight Club"],
    ]);
  });

  it("a TMDB failure is one warning with no title or URL, and the names that did load are saved", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    tmdb({ "/movie/550 en-US": "Fight Club" });
    await expect(storeTitleNames([FIGHT, WIRE])).resolves.toBeUndefined();
    expect(warn.mock.calls).toEqual([["title names: 3 of 4 lookups failed (first: TMDB 404)"]]);
    expect(rows()).toEqual([["movie", 550, "en", "Fight Club"]]);
  });

  it("a database failure is one warning (name and code only) and never a throw", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    tmdb({ "/movie/550 en-US": "Fight Club", "/movie/550 ar-SA": "نادي القتال" });
    m.executeRaw.mockRejectedValue(Object.assign(new Error('relation "TitleName" does not exist: Fight Club'), { code: "P2010" }));
    await expect(storeTitleNames([FIGHT])).resolves.toBeUndefined();
    expect(warn.mock.calls).toEqual([["title names not saved (Error P2010)"]]);
  });
});

describe("rememberTitleNames", () => {
  it("only schedules: the work runs after the response", async () => {
    tmdb({ "/movie/550 en-US": "Fight Club", "/movie/550 ar-SA": "نادي القتال" });
    expect(rememberTitleNames([FIGHT])).toBeUndefined();
    expect(m.after).toHaveBeenCalledTimes(1);
    expect(m.tmdbFetch).not.toHaveBeenCalled();
    expect(written()).toBeNull();
    await m.after.mock.calls[0][0]();
    expect(rows()).toHaveLength(2);
  });

  it("schedules nothing for nothing", () => {
    rememberTitleNames([]);
    rememberTitleNames([], []);
    expect(m.after).not.toHaveBeenCalled();
  });

  it("a refusal to schedule is a warning, not a throw: the write that called it still answers", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    m.after.mockImplementationOnce(() => {
      throw new Error("`after` was called outside a request scope");
    });
    expect(() => rememberTitleNames([FIGHT])).not.toThrow();
    expect(warn.mock.calls).toEqual([["title names not scheduled (Error)"]]);
  });
});

describe("rememberShownTitles (a library grid)", () => {
  it("stores the titles the page already fetched, in the page's language, without asking TMDB", async () => {
    rememberShownTitles(
      [
        { mediaType: "movie", id: 550, title: "نادي القتال" },
        { mediaType: "tv", id: 1438, title: "ذا واير" },
      ],
      "ar",
    );
    await m.after.mock.calls[0][0]();
    expect(m.tmdbFetch).not.toHaveBeenCalled();
    expect(rows()).toEqual([
      ["movie", 550, "ar", "نادي القتال"],
      ["tv", 1438, "ar", "ذا واير"],
    ]);
  });

  it("a page in title order stores nothing: these names are the keys that order sorts by", () => {
    // Storing them would move exactly the rows just shown (an Arabic name sorts after every Latin snapshot),
    // so the next page, read at the same offset, would start that many rows late.
    rememberShownTitles([{ mediaType: "movie", id: 550, title: "نادي القتال" }], "ar", true);
    expect(m.after).not.toHaveBeenCalled();
    rememberShownTitles([{ mediaType: "movie", id: 550, title: "نادي القتال" }], "ar", false);
    expect(m.after).toHaveBeenCalledTimes(1);
  });

  it("an unknown locale is English, and an empty grid schedules nothing", async () => {
    rememberShownTitles([], "ar");
    expect(m.after).not.toHaveBeenCalled();
    rememberShownTitles([{ mediaType: "movie", id: 550, title: "Fight Club" }], "fr");
    await m.after.mock.calls[0][0]();
    expect(rows()).toEqual([["movie", 550, "en", "Fight Club"]]);
  });
});
