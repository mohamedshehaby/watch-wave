import { beforeEach, describe, expect, it, vi } from "vitest";

// Every library write that stores a title snapshot asks for TMDB's title in both languages afterwards
// (src/lib/titleNames.ts), and nothing else does. The scheduling itself is covered in titleNames.test.ts.
const m = vi.hoisted(() => {
  const table = () => ({
    upsert: vi.fn(), deleteMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(),
    create: vi.fn(), delete: vi.fn(), createMany: vi.fn(), updateMany: vi.fn(), count: vi.fn(),
  });
  return {
    currentUserId: vi.fn(),
    remember: vi.fn(),
    allowImportBatch: vi.fn(),
    findByImdbId: vi.fn(),
    db: {
      watchStatus: table(), rating: table(), favorite: table(), customList: table(), customListItem: table(),
      titleNote: table(), $transaction: vi.fn(),
    },
  };
});
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({ default: m.db }));
vi.mock("@/lib/titleNames", () => ({ rememberTitleNames: m.remember }));
vi.mock("@/lib/authTokens", () => ({ allowImportBatch: m.allowImportBatch }));
vi.mock("@/lib/tmdb/externalIds", () => ({ findByImdbId: m.findByImdbId, findByTmdbId: vi.fn() }));
vi.mock("@/lib/tmdb/search", () => ({ searchMovies: vi.fn() }));

import { createList, setListMembership } from "@/lib/actions/customLists";
import { toggleFavorite } from "@/lib/actions/favorites";
import { importRows } from "@/lib/actions/libraryImport";
import { setNote } from "@/lib/actions/notes";
import { setRating } from "@/lib/actions/ratings";
import { setWatchStatus } from "@/lib/actions/watchStatus";

const LIST = "cjld2cjxh0000qzrmn831i7rn";
const media = { mediaType: "movie", tmdbId: 550, title: "نادي القتال", posterPath: "/p.jpg" } as const;
const KEY = expect.objectContaining({ mediaType: "movie", tmdbId: 550 });

beforeEach(() => {
  vi.clearAllMocks();
  m.currentUserId.mockResolvedValue("user1");
  m.db.favorite.findUnique.mockResolvedValue(null);
  m.db.customList.count.mockResolvedValue(0);
  m.db.customList.create.mockResolvedValue({ id: LIST, name: "A" });
  m.db.customList.findFirst.mockResolvedValue({ _count: { items: 0 } });
  m.db.$transaction.mockResolvedValue([]);
  m.allowImportBatch.mockResolvedValue(true);
  m.db.rating.findMany.mockResolvedValue([]);
  m.db.watchStatus.findMany.mockResolvedValue([]);
});

const writes: [string, () => Promise<unknown>, unknown][] = [
  ["setWatchStatus", () => setWatchStatus({ ...media, status: "watchlist" }), { status: "watchlist" }],
  ["setRating", () => setRating({ ...media, value: 8 }), { value: 8 }],
  ["toggleFavorite", () => toggleFavorite(media), { isFavorite: true }],
  ["setListMembership", () => setListMembership({ ...media, listId: LIST, member: true }), { member: true }],
  ["createList with a title", () => createList({ name: "A", add: media }), { list: { id: LIST, name: "A" } }],
  ["setNote", () => setNote({ ...media, body: "hi", expectedUserId: "user1" }), { body: "hi" }],
];

describe("a library write that stores a title", () => {
  it.each(writes)("%s remembers that title's names once, and answers as before", async (_, write, answer) => {
    await expect(write()).resolves.toEqual(answer);
    expect(m.remember).toHaveBeenCalledTimes(1);
    expect(m.remember).toHaveBeenCalledWith([KEY]);
  });

  it.each(writes)("%s signed out remembers nothing", async (_, write) => {
    m.currentUserId.mockResolvedValue(null);
    await expect(write()).resolves.toEqual({ error: "unauthenticated" });
    expect(m.remember).not.toHaveBeenCalled();
  });

  it("a write that fails remembers nothing", async () => {
    m.db.watchStatus.upsert.mockRejectedValue(new Error("db down"));
    await expect(setWatchStatus({ ...media, status: "watched" })).rejects.toThrow("db down");
    expect(m.remember).not.toHaveBeenCalled();
  });
});

describe("a write that stores no title remembers nothing", () => {
  it.each([
    ["clearing a status", () => setWatchStatus({ ...media, status: null })],
    ["clearing a rating", () => setRating({ ...media, value: null })],
    ["removing a favorite", async () => {
      m.db.favorite.findUnique.mockResolvedValue({ id: "f1" });
      return toggleFavorite(media);
    }],
    ["a favorite that is already there", async () => {
      m.db.favorite.findUnique.mockResolvedValue({ id: "f1" });
      return toggleFavorite({ ...media, want: true });
    }],
    ["leaving a list", () => setListMembership({ ...media, listId: LIST, member: false })],
    ["a full list", async () => {
      m.db.customList.findFirst.mockResolvedValue({ _count: { items: 500 } });
      m.db.customListItem.findUnique.mockResolvedValue(null);
      return setListMembership({ ...media, listId: LIST, member: true });
    }],
    ["a new list without a title", () => createList({ name: "A" })],
    ["deleting a note", () => setNote({ ...media, body: "  ", expectedUserId: "user1" })],
    ["a note that is too long", () => setNote({ ...media, body: "x".repeat(2001), expectedUserId: "user1" })],
  ])("%s", async (_, write) => {
    await write();
    expect(m.remember).not.toHaveBeenCalled();
  });
});

describe("importRows", () => {
  const candidate = (mediaType: "movie" | "tv", tmdbId: number, title: string) => ({
    mediaType, tmdbId, title, originalTitle: "原題", posterPath: null, year: 1999, voteCount: 10,
  });
  const found = (movies: unknown[], tv: unknown[] = []) => ({ movies, tv, episode: false });

  it("remembers the batch's matched titles once, reusing the English titles its lookups already returned", async () => {
    m.findByImdbId.mockImplementation(async (id: string) =>
      id === "tt0137523"
        ? found([candidate("movie", 550, "Fight Club")])
        : id === "tt0306414"
          ? found([], [candidate("tv", 1438, "The Wire")])
          : id === "tt0000001"
            ? found([candidate("movie", 7, "")]) // TMDB sent no English title: the original is stored, both languages are fetched
            : found([]),
    );
    const answer = await importRows({
      target: "watchlist",
      rows: [
        { row: 2, imdbId: "tt0137523" },
        { row: 3, imdbId: "tt0306414" },
        { row: 4, imdbId: "tt0000001" },
        { row: 5, imdbId: "tt9999999" },
      ],
    });
    expect(answer).toEqual({
      results: [
        { row: 2, status: "added" },
        { row: 3, status: "added" },
        { row: 4, status: "added" },
        { row: 5, status: "notFound" },
      ],
    });
    expect(m.remember).toHaveBeenCalledTimes(1);
    const [keys, known] = m.remember.mock.calls[0];
    expect(keys.map((k: { mediaType: string; tmdbId: number }) => `${k.mediaType}:${k.tmdbId}`)).toEqual(["movie:550", "tv:1438", "movie:7"]);
    expect(known).toEqual([
      { mediaType: "movie", tmdbId: 550, locale: "en", title: "Fight Club" },
      { mediaType: "tv", tmdbId: 1438, locale: "en", title: "The Wire" },
    ]);
  });

  it("remembers nothing when nothing matched, when refused, or when the write failed", async () => {
    m.findByImdbId.mockResolvedValue(found([]));
    await importRows({ target: "watched", rows: [{ row: 2, imdbId: "tt9999999" }] });
    m.allowImportBatch.mockResolvedValueOnce(false);
    await importRows({ target: "watched", rows: [{ row: 2, imdbId: "tt0137523" }] });
    m.currentUserId.mockResolvedValueOnce(null);
    await importRows({ target: "watched", rows: [{ row: 2, imdbId: "tt0137523" }] });
    m.findByImdbId.mockResolvedValue(found([candidate("movie", 550, "Fight Club")]));
    m.db.$transaction.mockRejectedValueOnce(new Error("db down"));
    await expect(importRows({ target: "watched", rows: [{ row: 2, imdbId: "tt0137523" }] })).rejects.toThrow("db down");
    // rememberTitleNames returns early on two empty lists, so a call with them schedules nothing.
    expect(m.remember.mock.calls.every(([keys, known]) => keys.length === 0 && known.length === 0)).toBe(true);
  });
});
