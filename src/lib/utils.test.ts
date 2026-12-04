import { describe, expect, it } from "vitest";
import { formatDate, formatRuntime, initials, listTitle, todayIso } from "@/lib/utils";

describe("todayIso", () => {
  it("is the UTC calendar date of an instant", () => {
    expect(todayIso(new Date("2026-12-02T23:59:59Z"))).toBe("2026-12-02");
    expect(todayIso(new Date("2026-12-03T00:00:00Z"))).toBe("2026-12-03");
  });
});

describe("listTitle", () => {
  it("turns a snake_case list kind into a title with a lowercase second word", () => {
    expect(listTitle("top_rated")).toBe("Top rated");
  });
});

describe("formatDate", () => {
  it("formats ISO dates in long US form", () => {
    expect(formatDate("1963-12-18")).toBe("December 18, 1963");
  });
  it("returns null for empty or invalid input", () => {
    expect(formatDate(null)).toBeNull();
    expect(formatDate("")).toBeNull();
    expect(formatDate("not-a-date")).toBeNull();
  });
  it("returns null for a rolled-over date", () => {
    expect(formatDate("2020-13-45")).toBeNull();
  });
});

describe("initials", () => {
  it("takes the first letter of the first two words, uppercased", () => {
    expect(initials("Brad Pitt")).toBe("BP");
    expect(initials("madonna")).toBe("M");
    expect(initials("Jean Claude Van Damme")).toBe("JC");
  });
  it("falls back to a placeholder for blank input", () => {
    expect(initials("  ")).toBe("?");
  });
});

describe("formatRuntime", () => {
  it("formats hours and minutes", () => {
    expect(formatRuntime(139)).toBe("2h 19m");
  });
  it("omits the hours when under 60 minutes", () => {
    expect(formatRuntime(45)).toBe("45m");
  });
  it("omits the minutes when they are exactly zero", () => {
    expect(formatRuntime(120)).toBe("2h");
  });
  it("returns null for null, undefined, zero or negative input", () => {
    expect(formatRuntime(null)).toBeNull();
    expect(formatRuntime(undefined)).toBeNull();
    expect(formatRuntime(0)).toBeNull();
    expect(formatRuntime(-5)).toBeNull();
  });
});
