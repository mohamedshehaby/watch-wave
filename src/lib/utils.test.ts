import { describe, expect, it } from "vitest";
import { listTitle } from "@/lib/utils";

describe("listTitle", () => {
  it("turns a snake_case list kind into a title with a lowercase second word", () => {
    expect(listTitle("top_rated")).toBe("Top rated");
  });
});
