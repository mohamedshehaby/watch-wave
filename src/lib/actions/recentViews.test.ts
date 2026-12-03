import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCurrentUserId, mockUpsert, mockFindMany, mockDeleteMany } = vi.hoisted(() => ({
  mockCurrentUserId: vi.fn(),
  mockUpsert: vi.fn(),
  mockFindMany: vi.fn(),
  mockDeleteMany: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/db", () => ({
  default: { recentView: { upsert: mockUpsert, findMany: mockFindMany, deleteMany: mockDeleteMany } },
}));

import { getRecentViews, recordRecentView } from "@/lib/actions/recentViews";
import { pickSummary } from "@/lib/recent";
import { RECENT_MAX, type MediaSummary } from "@/lib/types";

const media = (over: Partial<MediaSummary> = {}): MediaSummary => ({
  mediaType: "movie",
  id: 42,
  title: "Test Movie",
  overview: "An overview.",
  posterPath: "/p.jpg",
  backdropPath: "/b.jpg",
  releaseDate: "2024-05-01",
  rating: 7.5,
  genres: ["Action", "Drama", "Comedy", "Horror", "Thriller"],
  ...over,
});

const NOW = new Date("2026-12-02T10:00:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime("2026-12-02T10:00:00.000Z");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("recordRecentView", () => {
  it("returns { error: unauthenticated } when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(recordRecentView(media())).resolves.toEqual({ error: "unauthenticated" });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("upserts on the userId/mediaType/tmdbId key with the picked summary and the current time", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindMany.mockResolvedValue([]);
    const input = media();
    await expect(recordRecentView(input)).resolves.toEqual({ ok: true });
    expect(mockUpsert).toHaveBeenCalledWith({
      where: { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 42 } },
      create: { userId: "user1", mediaType: "movie", tmdbId: 42, summary: pickSummary(input), viewedAt: NOW },
      update: { summary: pickSummary(input), viewedAt: NOW },
    });
    const stored = mockUpsert.mock.calls[0][0].create.summary;
    expect(stored.overview).toBe("");
    expect(stored.genres).toHaveLength(3);
  });

  it("stores what pickSummary stores, dropping fields that are not part of MediaSummary", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindMany.mockResolvedValue([]);
    await recordRecentView({ ...media(), runtime: 120 } as MediaSummary);
    const { create } = mockUpsert.mock.calls[0][0];
    expect(create.summary).not.toHaveProperty("runtime");
    expect(create.summary).toEqual(pickSummary(media()));
  });

  it("trims to the newest RECENT_MAX rows", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindMany.mockResolvedValue([{ id: "old1" }, { id: "old2" }]);
    await recordRecentView(media());
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: { viewedAt: "desc" },
      skip: RECENT_MAX,
      select: { id: true },
    });
    expect(mockDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ["old1", "old2"] } } });
  });

  it("does not delete when the user has RECENT_MAX rows or fewer", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindMany.mockResolvedValue([]);
    await recordRecentView(media());
    expect(mockDeleteMany).not.toHaveBeenCalled();
  });

  it.each([
    ["person mediaType", { ...media(), mediaType: "person" }],
    ["negative id", { ...media(), id: -1 }],
    ["fractional id", { ...media(), id: 1.5 }],
    ["empty title", { ...media(), title: "" }],
    ["string genres", { ...media(), genres: "Action" }],
    ["null", null],
    ["too many genres", { ...media(), genres: Array.from({ length: 11 }, (_, i) => `G${i}`) }],
    ["overlong genre", { ...media(), genres: ["x".repeat(41)] }],
    ["rating above 10", { ...media(), rating: 11 }],
  ])("rejects a malformed summary (%s) without touching the db", async (_name, input) => {
    mockCurrentUserId.mockResolvedValue("user1");
    await expect(recordRecentView(input as unknown as MediaSummary)).rejects.toThrow();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("slices an oversize title and nulls non-TMDB image paths, still writing", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindMany.mockResolvedValue([]);
    await expect(recordRecentView({ ...media(), title: "x".repeat(301), posterPath: "https://evil.example/p.jpg", backdropPath: "/a/b.jpg" })).resolves.toEqual({ ok: true });
    const { create } = mockUpsert.mock.calls[0][0];
    expect(create.summary).toMatchObject({ title: "x".repeat(300), posterPath: null, backdropPath: null });
  });

  it("accepts null poster and backdrop paths", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindMany.mockResolvedValue([]);
    await expect(recordRecentView({ ...media(), posterPath: null, backdropPath: null })).resolves.toEqual({ ok: true });
  });

  it("throws on malformed input even when signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(recordRecentView({ ...media(), id: -1 })).rejects.toThrow();
    expect(mockCurrentUserId).not.toHaveBeenCalled();
  });
});

describe("getRecentViews", () => {
  it("returns [] when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(getRecentViews()).resolves.toEqual([]);
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it("returns the user's rows newest first as RecentItems", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindMany.mockResolvedValue([
      { summary: pickSummary(media({ id: 2 })), viewedAt: new Date("2026-12-02T09:00:00.000Z") },
      { summary: pickSummary(media({ id: 1 })), viewedAt: new Date("2026-12-01T09:00:00.000Z") },
    ]);
    const result = await getRecentViews();
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: { viewedAt: "desc" },
      take: RECENT_MAX,
    });
    expect(result).toEqual([
      { ...pickSummary(media({ id: 2 })), viewedAt: "2026-12-02T09:00:00.000Z" },
      { ...pickSummary(media({ id: 1 })), viewedAt: "2026-12-01T09:00:00.000Z" },
    ]);
  });

  it.each([
    ["null", null],
    ["a string", "text"],
    ["an array", []],
    ["an empty object", {}],
    ["a person", { ...pickSummary(media()), mediaType: "person" }],
  ])("filters out a row whose stored JSON is %s", async (_name, bad) => {
    mockCurrentUserId.mockResolvedValue("user1");
    const good = { summary: pickSummary(media({ id: 7 })), viewedAt: new Date("2026-12-02T09:00:00.000Z") };
    mockFindMany.mockResolvedValue([good, { summary: bad, viewedAt: new Date("2026-12-01T09:00:00.000Z") }]);
    const result = await getRecentViews();
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(7);
  });
});
