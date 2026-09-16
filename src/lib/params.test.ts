import { describe, expect, it } from "vitest";
import { parseId, parsePage } from "@/lib/params";

describe("parsePage", () => {
  it("defaults to 1 for a missing, empty or non-numeric value", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("NaN")).toBe(1);
  });

  it("clamps zero and negative values up to 1", () => {
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-3")).toBe(1);
  });

  it("floors fractional values", () => {
    expect(parsePage("2.9")).toBe(2);
    expect(parsePage("1.0")).toBe(1);
  });

  it("passes plain positive integers through", () => {
    expect(parsePage("2")).toBe(2);
    expect(parsePage("500")).toBe(500);
  });

  it("rejects Infinity, which Number() otherwise accepts", () => {
    expect(parsePage("Infinity")).toBe(1);
    expect(parsePage("-Infinity")).toBe(1);
  });

  it("accepts JS numeric-literal syntax, unlike parseId", () => {
    // Deliberate: a page number is only ever forwarded to TMDB as a number,
    // so exotic-but-finite syntax is harmless. An id selects a resource, so
    // parseId stays strict. This mirrors the behaviour the genre pages
    // already shipped.
    expect(parsePage("1e1")).toBe(10);
  });
});

describe("parseId", () => {
  it("returns the number for a run of digits", () => {
    expect(parseId("0")).toBe(0);
    expect(parseId("28")).toBe(28);
    expect(parseId("969681")).toBe(969681);
  });

  it("returns null for anything that is not exactly digits", () => {
    expect(parseId(undefined)).toBeNull();
    expect(parseId("")).toBeNull();
    expect(parseId("abc")).toBeNull();
    expect(parseId("1e1")).toBeNull();
    expect(parseId("1.0")).toBeNull();
    expect(parseId("-1")).toBeNull();
    expect(parseId(" 28")).toBeNull();
    expect(parseId("28 ")).toBeNull();
    expect(parseId("0x1c")).toBeNull();
  });
});
