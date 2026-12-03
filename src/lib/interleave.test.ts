import { describe, expect, it } from "vitest";
import { interleave } from "./interleave";

describe("interleave", () => {
  it("alternates the two lists, first list first", () => {
    expect(interleave([1, 2, 3], ["a", "b", "c"], 6)).toEqual([1, "a", 2, "b", 3, "c"]);
  });
  it("stops at the limit", () => {
    expect(interleave([1, 2, 3], ["a", "b", "c"], 3)).toEqual([1, "a", 2]);
  });
  it("keeps going with the longer list when the other runs out", () => {
    expect(interleave([1], ["a", "b", "c"], 10)).toEqual([1, "a", "b", "c"]);
  });
  it("returns the other list when one is empty", () => {
    expect(interleave([], ["a", "b"], 10)).toEqual(["a", "b"]);
    expect(interleave([1, 2], [], 10)).toEqual([1, 2]);
  });
});
