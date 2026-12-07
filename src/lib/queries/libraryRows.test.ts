import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const m = vi.hoisted(() => {
  const table = () => ({ findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn() });
  return {
    currentUserId: vi.fn(),
    db: { $queryRaw: vi.fn(), watchStatus: table(), rating: table(), favorite: table(), customList: table(), customListItem: table() },
  };
});
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({ default: m.db }));

import { getListPage } from "@/lib/actions/customLists";
import { getFavorites } from "@/lib/actions/favorites";
import { getRatingsPage } from "@/lib/actions/ratings";
import { getWatchStatusPage, getWatchlistHead } from "@/lib/actions/watchStatus";
import { findWhere } from "@/lib/queries/libraryRows";

const LIST = "cjld2cjxh0000qzrmn831i7rn";
/** The SQL text and bound values of the last $queryRaw call. */
const lastRaw = () => {
  const [strings, ...values] = m.db.$queryRaw.mock.lastCall as [string[], ...unknown[]];
  const sql = Prisma.sql(strings, ...(values as Prisma.Sql[]));
  return { text: sql.sql.replace(/\s+/g, " ").trim(), values: sql.values };
};

beforeEach(() => {
  vi.clearAllMocks();
  m.currentUserId.mockResolvedValue("user1");
  m.db.$queryRaw.mockResolvedValue([{ id: "raw" }]);
  m.db.customList.findFirst.mockResolvedValue({ id: LIST, name: "A", shareToken: null });
});

describe("findWhere", () => {
  it("is empty without a filter, so the default query is today's", () => {
    expect(findWhere({})).toEqual({});
    expect(findWhere({ sort: "oldest" })).toEqual({});
  });

  it.each([
    ["100%", "100\\%"],
    ["a_b", "a\\_b"],
    ["a\\b", "a\\\\b"],
    ["\\%_", "\\\\\\%\\_"],
  ])("escapes LIKE syntax in %s, which Prisma passes through", (q, contains) => {
    expect(findWhere({ q, type: "tv" })).toEqual({ mediaType: "tv", title: { contains, mode: "insensitive" } });
  });
});

describe("the library reads with a find", () => {
  const filter = { mediaType: "movie", title: { contains: "50\\%", mode: "insensitive" } };
  const find = { q: "50%", type: "movie" as const };

  it("filters and counts with the same where, oldest first", async () => {
    await getWatchStatusPage("watched", 2, { ...find, sort: "oldest" });
    const where = { userId: "user1", status: "WATCHED", ...filter };
    expect(m.db.watchStatus.findMany).toHaveBeenCalledWith({
      where, orderBy: [{ updatedAt: "asc" }, { id: "asc" }], skip: 20, take: 20,
    });
    expect(m.db.watchStatus.count).toHaveBeenCalledWith({ where });

    await getListPage(LIST, 1, { ...find, sort: "oldest" });
    expect(m.db.customListItem.findMany).toHaveBeenCalledWith({
      where: { listId: LIST, list: { userId: "user1" }, ...filter },
      orderBy: [{ addedAt: "asc" }, { id: "asc" }], skip: 0, take: 20,
    });

    await getFavorites(undefined, { ...find, sort: "oldest" });
    expect(m.db.favorite.findMany).toHaveBeenCalledWith({
      where: { userId: "user1", ...filter }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  });

  it.each([["rating", "desc"], ["rating-asc", "asc"]] as const)("sorts ratings by %s, then newest", async (sort, value) => {
    await getRatingsPage(1, { sort });
    expect(m.db.rating.findMany).toHaveBeenCalledWith({
      where: { userId: "user1" }, orderBy: [{ value }, { updatedAt: "desc" }, { id: "desc" }], skip: 0, take: 20,
    });
  });

  it("title order is one parameterised query: owner, filter, collation, tie-break, page", async () => {
    m.db.watchStatus.count.mockResolvedValue(41);
    const page = await getWatchStatusPage("watchlist", 3, { ...find, sort: "title" });
    expect(page).toEqual({ items: [{ id: "raw" }], total: 41, pageSize: 20 });
    expect(m.db.watchStatus.findMany).not.toHaveBeenCalled();
    expect(lastRaw()).toEqual({
      text:
        'SELECT * FROM "WatchStatus" WHERE "userId" = ? AND "status" = ?::"WatchState" AND "mediaType" = ? ' +
        'AND "title" ILIKE ? ORDER BY "title" COLLATE "en-x-icu", "id" LIMIT ?::bigint OFFSET ?::bigint',
      values: ["user1", "WATCHLIST", "movie", "%50\\%%", 20, 40],
    });
  });

  it("every table's title order is scoped to the user", async () => {
    for (const read of [
      () => getRatingsPage(1, { sort: "title" }),
      () => getFavorites(undefined, { sort: "title" }),
      () => getListPage(LIST, 1, { sort: "title" }),
      () => getWatchlistHead(200, { sort: "title" }),
    ]) {
      await read();
      expect(lastRaw().text).toContain('"userId" = ?');
      expect(lastRaw().values).toContain("user1");
    }
  });

  it("re-parses what a client sends and reads nothing signed out", async () => {
    await getWatchStatusPage("watched", 1, { q: { not: "x" }, type: {}, sort: "id; DROP" } as never);
    expect(m.db.watchStatus.findMany).toHaveBeenCalledWith({
      where: { userId: "user1", status: "WATCHED" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: 0, take: 20,
    });
    vi.clearAllMocks();
    m.currentUserId.mockResolvedValue(null);
    await expect(getFavorites(undefined, { sort: "title" })).resolves.toEqual([]);
    await expect(getWatchlistHead(200, { sort: "title" })).resolves.toEqual([]);
    expect(m.db.$queryRaw).not.toHaveBeenCalled();
  });
});
