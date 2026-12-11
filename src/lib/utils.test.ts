import { describe, expect, it } from "vitest";
import { formatDate, formatRuntime, initials, todayIso } from "@/lib/utils";

describe("todayIso", () => {
  it("is the UTC calendar date of an instant", () => {
    expect(todayIso(new Date("2026-12-02T23:59:59Z"))).toBe("2026-12-02");
    expect(todayIso(new Date("2026-12-03T00:00:00Z"))).toBe("2026-12-03");
  });
});

describe("formatDate", () => {
  it("formats ISO dates in long US form", () => {
    expect(formatDate("1963-12-18", "en")).toBe("December 18, 1963");
  });
  it("formats Arabic dates with a month name and Latin digits", () => {
    expect(formatDate("1963-12-18", "ar")).toBe("18 ديسمبر 1963");
  });
  it("returns null for empty or invalid input", () => {
    expect(formatDate(null, "en")).toBeNull();
    expect(formatDate("", "ar")).toBeNull();
    expect(formatDate("not-a-date", "en")).toBeNull();
  });
  it("returns null for a rolled-over date", () => {
    expect(formatDate("2020-13-45", "en")).toBeNull();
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
    expect(formatRuntime(139, "en")).toBe("2h 19m");
  });
  it("uses the Arabic abbreviations with Latin digits", () => {
    expect(formatRuntime(139, "ar")).toBe("2 س 19 د");
    expect(formatRuntime(45, "ar")).toBe("45 د");
    expect(formatRuntime(120, "ar")).toBe("2 س");
  });
  it("omits the hours when under 60 minutes", () => {
    expect(formatRuntime(45, "en")).toBe("45m");
  });
  it("omits the minutes when they are exactly zero", () => {
    expect(formatRuntime(120, "en")).toBe("2h");
  });
  it("returns null for null, undefined, zero or negative input", () => {
    expect(formatRuntime(null, "en")).toBeNull();
    expect(formatRuntime(undefined, "en")).toBeNull();
    expect(formatRuntime(0, "ar")).toBeNull();
    expect(formatRuntime(-5, "en")).toBeNull();
  });
});
