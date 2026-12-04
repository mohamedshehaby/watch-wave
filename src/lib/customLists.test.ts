import { describe, expect, it } from "vitest";
import { LIST_NAME_MAX, clampListPage, listIdSchema, listNameKey, listNameSchema } from "@/lib/customLists";

describe("listNameSchema", () => {
  it("trims and keeps the name", () => {
    expect(listNameSchema.parse("  Weekend picks ")).toBe("Weekend picks");
  });

  it("rejects blank and whitespace-only names", () => {
    expect(listNameSchema.safeParse("").success).toBe(false);
    expect(listNameSchema.safeParse("   ").success).toBe(false);
  });

  it("accepts exactly LIST_NAME_MAX characters and rejects one more", () => {
    expect(LIST_NAME_MAX).toBe(60);
    expect(listNameSchema.safeParse("x".repeat(60)).success).toBe(true);
    expect(listNameSchema.safeParse("x".repeat(61)).success).toBe(false);
    // Measured after trimming.
    expect(listNameSchema.safeParse(` ${"x".repeat(60)} `).success).toBe(true);
  });
});

describe("listIdSchema", () => {
  it("accepts a cuid and rejects anything else", () => {
    expect(listIdSchema.safeParse("cjld2cjxh0000qzrmn831i7rn").success).toBe(true);
    expect(listIdSchema.safeParse("123").success).toBe(false);
    expect(listIdSchema.safeParse("../etc").success).toBe(false);
    expect(listIdSchema.safeParse("").success).toBe(false);
  });
});

describe("name normalisation", () => {
  const key = (raw: string) => listNameKey(listNameSchema.parse(raw));

  it("applies NFKC, so NFD and NFC spellings collide", () => {
    const nfd = "Cafe\u0301";
    const nfc = "Caf\u00e9";
    expect(nfd).not.toBe(nfc);
    expect(listNameSchema.parse(nfd)).toBe(nfc);
    expect(key(nfd)).toBe(key(nfc));
  });

  it("collapses inner whitespace before trimming", () => {
    expect(listNameSchema.parse("  My \t  list ")).toBe("My list");
    expect(key("My  list")).toBe(key("My list"));
  });

  it("measures length after normalising", () => {
    expect(listNameSchema.safeParse(`${"x".repeat(30)}${" ".repeat(10)}${"x".repeat(30)}`).success).toBe(false);
    expect(listNameSchema.safeParse(`${"x".repeat(29)}${" ".repeat(10)}${"x".repeat(30)}`).success).toBe(true);
  });

  it("lower-cases for the key, which may be longer than the name", () => {
    const name = listNameSchema.parse("\u0130".repeat(60));
    expect(name).toHaveLength(60);
    expect(listNameKey(name).length).toBeGreaterThan(60);
    expect(key("Weekend PICKS")).toBe("weekend picks");
  });
});

describe("clampListPage", () => {
  it("treats a bad page as 1 and never goes past the last page a full list can have (25)", () => {
    expect(clampListPage(3)).toBe(3);
    for (const bad of [0, -2, 1.5, Number.NaN]) expect(clampListPage(bad)).toBe(1);
    expect(clampListPage(25)).toBe(25);
    expect(clampListPage(1e9)).toBe(25);
  });
});

describe("custom_lists migration", () => {
  it("stores nameKey as TEXT, so a lower-cased 60-char name never overflows", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("prisma/migrations/20261203120000_custom_lists/migration.sql", "utf8");
    expect(sql).toMatch(/"nameKey" TEXT NOT NULL/);
    expect(sql).toMatch(/"name" VARCHAR\(60\) NOT NULL/);
  });
});

describe("list_share_token migration", () => {
  it("adds a nullable, unique shareToken with no default, so no existing list becomes shared", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("prisma/migrations/20261204120000_list_share_token/migration.sql", "utf8");
    expect(sql).toMatch(/ALTER TABLE "CustomList" ADD COLUMN\s+"shareToken" TEXT;/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX "CustomList_shareToken_key" ON "CustomList"\("shareToken"\);/);
    expect(sql).not.toMatch(/DEFAULT|NOT NULL|DROP/);
  });
});
