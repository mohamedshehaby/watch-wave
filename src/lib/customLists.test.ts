import { describe, expect, it } from "vitest";
import { LIST_NAME_MAX, listIdSchema, listNameSchema } from "@/lib/customLists";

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
