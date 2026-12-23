import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFERENCES,
  MAX_GENRES,
  START_PAGES,
  startPath,
  toPreferences,
  toStartPage,
} from "@/lib/preferences";
import { preferencesSchema } from "@/lib/preferencesSchema";

const valid = { language: null, startPage: "home", movieGenreIds: [], tvGenreIds: [], hideSpoilers: false };
const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("preferencesSchema", () => {
  it("accepts the defaults and both languages", () => {
    expect(preferencesSchema.parse(DEFAULT_PREFERENCES)).toEqual(DEFAULT_PREFERENCES);
    for (const language of ["en", "ar", null]) expect(preferencesSchema.safeParse({ ...valid, language }).success).toBe(true);
  });

  it("stores genre ids deduped and sorted", () => {
    const parsed = preferencesSchema.parse({ ...valid, movieGenreIds: [28, 18, 28], tvGenreIds: [35, 16] });
    expect(parsed.movieGenreIds).toEqual([18, 28]);
    expect(parsed.tvGenreIds).toEqual([16, 35]);
  });

  it(`allows ${MAX_GENRES} distinct genres per type and refuses one more`, () => {
    expect(preferencesSchema.safeParse({ ...valid, movieGenreIds: ids(MAX_GENRES) }).success).toBe(true);
    expect(preferencesSchema.safeParse({ ...valid, tvGenreIds: [...ids(MAX_GENRES), 1, 2] }).success).toBe(true);
    expect(preferencesSchema.safeParse({ ...valid, movieGenreIds: ids(MAX_GENRES + 1) }).success).toBe(false);
    expect(preferencesSchema.safeParse({ ...valid, tvGenreIds: ids(MAX_GENRES + 1) }).success).toBe(false);
  });

  it.each([
    ["an unknown language", { language: "fr" }],
    ["an unknown start page", { startPage: "stats" }],
    ["a zero id", { movieGenreIds: [0] }],
    ["a negative id", { tvGenreIds: [-1] }],
    ["a fractional id", { movieGenreIds: [1.5] }],
    ["an id past INTEGER", { movieGenreIds: [2 ** 31] }],
    ["a string id", { tvGenreIds: ["18"] }],
    ["a non-boolean switch", { hideSpoilers: "yes" }],
    ["a missing field", { hideSpoilers: undefined }],
  ])("refuses %s", (_name, patch) => {
    expect(preferencesSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });
});

describe("startPath", () => {
  it("maps each start page to its locale-free path", () => {
    expect(START_PAGES.map(startPath)).toEqual(["/", "/watchlist", "/upcoming"]);
  });
});

describe("toPreferences", () => {
  it("is the defaults for a user with no row", () => {
    expect(toPreferences(null)).toEqual({
      language: null, startPage: "home", movieGenreIds: [], tvGenreIds: [], hideSpoilers: false,
    });
  });

  it("keeps a stored row and falls back on values it does not know", () => {
    const row = { language: "ar", startPage: "upcoming", movieGenreIds: [18], tvGenreIds: [35], hideSpoilers: true };
    expect(toPreferences(row)).toEqual(row);
    expect(toPreferences({ ...row, language: "fr", startPage: "stats" })).toMatchObject({ language: null, startPage: "home" });
    expect(toStartPage(undefined)).toBe("home");
  });
});
