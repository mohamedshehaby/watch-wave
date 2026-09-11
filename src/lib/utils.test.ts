import { describe, expect, it } from "vitest";
import { formatDate, initials, listTitle } from "@/lib/utils";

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
