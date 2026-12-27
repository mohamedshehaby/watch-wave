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
import { isRaw, titleMatches, typeWhere } from "@/lib/queries/libraryRows";

const LIST = "cjld2cjxh0000qzrmn831i7rn";
const flat = (sql: Prisma.Sql) => ({ text: sql.sql.replace(/\s+/g, " ").trim(), values: sql.values });
/** The SQL text and bound values of every $queryRaw call, in order. */
const raws = () =>
  m.db.$queryRaw.mock.calls.map(([strings, ...values]) => flat(Prisma.sql(strings as string[], ...(values as Prisma.Sql[]))));
const tables = [m.db.watchStatus, m.db.rating, m.db.favorite, m.db.customListItem];
const prismaUntouched = () => {
  for (const table of tables) {
    expect(table.findMany).not.toHaveBeenCalled();
    expect(table.count).not.toHaveBeenCalled();
  }
};

// What a search adds to a raw query: the stored title, or TMDB's title in any language.
const MATCH =
  'AND (r."title" ILIKE ? OR EXISTS ( SELECT 1 FROM "TitleName" n ' +
  'WHERE n."mediaType" = r."mediaType" AND n."tmdbId" = r."tmdbId" AND n."title" ILIKE ?))';
// Title order: the name in the page's language when there is one, else the stored title.
const BY_TITLE =
  'ORDER BY COALESCE(( SELECT n."title" FROM "TitleName" n ' +
  'WHERE n."mediaType" = r."mediaType" AND n."tmdbId" = r."tmdbId" AND n."locale" = ? ), r."title") COLLATE "en-x-icu", r."id"';
const PAGE = "LIMIT ?::bigint OFFSET ?::bigint";

beforeEach(() => {
  vi.clearAllMocks();
  m.currentUserId.mockResolvedValue("user1");
  // A page read asks for rows and, with a search, for their count; both mocks answer either shape.
  m.db.$queryRaw.mockResolvedValue([{ id: "raw", total: 7 }]);
  m.db.customList.findFirst.mockResolvedValue({ id: LIST, name: "A", shareToken: null });
});

describe("which way a find is read", () => {
  it("only a search or title order is raw", () => {
    expect([{}, { type: "tv" }, { sort: "oldest" }, { sort: "rating" }].map((find) => isRaw(find as never))).toEqual([false, false, false, false]);
    expect([{ q: "a" }, { sort: "title" }, { q: "a", sort: "oldest" }].map((find) => isRaw(find as never))).toEqual([true, true, true]);
  });

  it("the Prisma filter is the type alone, and empty without one, so the default query is today's", () => {
    expect(typeWhere()).toEqual({});
    expect(typeWhere("tv")).toEqual({ mediaType: "tv" });
  });

  it.each([
    ["100%", "%100\\%%"],
    ["a_b", "%a\\_b%"],
    ["a\\b", "%a\\\\b%"],
    ["\\%_", "%\\\\\\%\\_%"],
    ["نادي", "%نادي%"],
  ])("a search for %s is one escaped pattern for the stored title and for every language's name", (q, pattern) => {
    expect(flat(titleMatches(q))).toEqual({ text: MATCH.slice(4), values: [pattern, pattern] });
  });
});

describe("the library reads without a search or title order are the Prisma queries they were", () => {
  it("plain, by type and oldest first: no raw query", async () => {
    await getWatchStatusPage("watched", 2, { type: "movie", sort: "oldest" }, "ar");
    const where = { userId: "user1", status: "WATCHED", mediaType: "movie" };
    expect(m.db.watchStatus.findMany).toHaveBeenCalledWith({ where, orderBy: [{ updatedAt: "asc" }, { id: "asc" }], skip: 20, take: 20 });
    expect(m.db.watchStatus.count).toHaveBeenCalledWith({ where });

    await getWatchlistHead(200, {}, "ar");
    expect(m.db.watchStatus.findMany).toHaveBeenLastCalledWith({
      where: { userId: "user1", status: "WATCHLIST" }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 200,
    });

    await getListPage(LIST, 1, { type: "movie", sort: "oldest" });
    const listWhere = { listId: LIST, list: { userId: "user1" }, mediaType: "movie" };
    expect(m.db.customListItem.findMany).toHaveBeenCalledWith({ where: listWhere, orderBy: [{ addedAt: "asc" }, { id: "asc" }], skip: 0, take: 20 });
    expect(m.db.customListItem.count).toHaveBeenCalledWith({ where: listWhere });

    await getFavorites(undefined, { type: "movie", sort: "oldest" });
    expect(m.db.favorite.findMany).toHaveBeenCalledWith({
      where: { userId: "user1", mediaType: "movie" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    await getFavorites(4);
    expect(m.db.favorite.findMany).toHaveBeenLastCalledWith({ where: { userId: "user1" }, orderBy: { createdAt: "desc" }, take: 4 });

    await getRatingsPage(1);
    expect(m.db.rating.findMany).toHaveBeenCalledWith({
      where: { userId: "user1" }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: 0, take: 20,
    });
    expect(m.db.rating.count).toHaveBeenCalledWith({ where: { userId: "user1" } });
    expect(m.db.$queryRaw).not.toHaveBeenCalled();
  });

  it.each([["rating", "desc"], ["rating-asc", "asc"]] as const)("sorts ratings by %s, then newest", async (sort, value) => {
    await getRatingsPage(1, { sort });
    expect(m.db.rating.findMany).toHaveBeenCalledWith({
      where: { userId: "user1" }, orderBy: [{ value }, { updatedAt: "desc" }, { id: "desc" }], skip: 0, take: 20,
    });
  });
});

describe("a search", () => {
  const find = { q: "50%", type: "movie" as const };
  const P = "%50\\%%";

  it("reads the page and its total with the same filter, both raw, in the tab's own order", async () => {
    const page = await getWatchStatusPage("watched", 2, { ...find, sort: "oldest" }, "ar");
    expect(page).toEqual({ items: [{ id: "raw", total: 7 }], total: 7, pageSize: 20 });
    const scope = 'FROM "WatchStatus" r WHERE r."userId" = ? AND r."status" = ?::"WatchState" AND r."mediaType" = ? ' + MATCH;
    expect(raws()).toEqual([
      { text: `SELECT r.* ${scope} ORDER BY r."updatedAt" ASC, r."id" ASC ${PAGE}`, values: ["user1", "WATCHED", "movie", P, P, 20, 20] },
      { text: `SELECT count(*)::int AS "total" ${scope}`, values: ["user1", "WATCHED", "movie", P, P] },
    ]);
    prismaUntouched();
  });

  it("newest first by default, on every table, each scoped to the user", async () => {
    await getWatchlistHead(200, { q: "a" });
    await getRatingsPage(1, { q: "a" });
    await getFavorites(undefined, { q: "a" });
    await getListPage(LIST, 3, { q: "a" });
    const [head, ratings, ratingCount, favorites, items, itemCount] = raws();
    expect(head).toEqual({
      text: `SELECT r.* FROM "WatchStatus" r WHERE r."userId" = ? AND r."status" = ?::"WatchState" ${MATCH} ORDER BY r."updatedAt" DESC, r."id" DESC ${PAGE}`,
      values: ["user1", "WATCHLIST", "%a%", "%a%", 200, 0],
    });
    expect(ratings).toEqual({
      text: `SELECT r.* FROM "Rating" r WHERE r."userId" = ? ${MATCH} ORDER BY r."updatedAt" DESC, r."id" DESC ${PAGE}`,
      values: ["user1", "%a%", "%a%", 20, 0],
    });
    expect(ratingCount).toEqual({ text: `SELECT count(*)::int AS "total" FROM "Rating" r WHERE r."userId" = ? ${MATCH}`, values: ["user1", "%a%", "%a%"] });
    // Every favorite that matches: no LIMIT.
    expect(favorites).toEqual({
      text: `SELECT r.* FROM "Favorite" r WHERE r."userId" = ? ${MATCH} ORDER BY r."createdAt" DESC, r."id" DESC`,
      values: ["user1", "%a%", "%a%"],
    });
    const list = 'FROM "CustomListItem" r WHERE r."listId" = (SELECT "id" FROM "CustomList" WHERE "id" = ? AND "userId" = ?)';
    expect(items).toEqual({
      text: `SELECT r.* ${list} ${MATCH} ORDER BY r."addedAt" DESC, r."id" DESC ${PAGE}`,
      values: [LIST, "user1", "%a%", "%a%", 20, 40],
    });
    expect(itemCount).toEqual({ text: `SELECT count(*)::int AS "total" ${list} ${MATCH}`, values: [LIST, "user1", "%a%", "%a%"] });
    prismaUntouched();
  });

  it.each([["rating", "DESC"], ["rating-asc", "ASC"]] as const)("keeps the Rated tab's %s order", async (sort, dir) => {
    await getRatingsPage(1, { q: "a", sort });
    expect(raws()[0].text).toContain(`ORDER BY r."value" ${dir}, r."updatedAt" DESC, r."id" DESC LIMIT`);
  });
});

describe("title order", () => {
  it("is one parameterised query: owner, filter, the page's language, collation, tie-break, page", async () => {
    const page = await getWatchStatusPage("watchlist", 3, { q: "50%", type: "movie", sort: "title" }, "ar");
    expect(page).toEqual({ items: [{ id: "raw", total: 7 }], total: 7, pageSize: 20 });
    expect(raws()[0]).toEqual({
      text:
        'SELECT r.* FROM "WatchStatus" r WHERE r."userId" = ? AND r."status" = ?::"WatchState" AND r."mediaType" = ? ' +
        `${MATCH} ${BY_TITLE} ${PAGE}`,
      values: ["user1", "WATCHLIST", "movie", "%50\\%%", "%50\\%%", "ar", 20, 40],
    });
  });

  it("without a search the total is still Prisma's count, and the language defaults to English", async () => {
    m.db.rating.count.mockResolvedValue(41);
    const page = await getRatingsPage(1, { type: "tv", sort: "title" }, "fr");
    expect(page.total).toBe(41);
    expect(m.db.rating.count).toHaveBeenCalledWith({ where: { userId: "user1", mediaType: "tv" } });
    expect(raws()).toEqual([
      { text: `SELECT r.* FROM "Rating" r WHERE r."userId" = ? AND r."mediaType" = ? ${BY_TITLE} ${PAGE}`, values: ["user1", "tv", "en", 20, 0] },
    ]);
  });

  it("every table's title order is scoped to the user and reads the page's language", async () => {
    for (const read of [
      () => getRatingsPage(1, { sort: "title" }, "ar"),
      () => getFavorites(undefined, { sort: "title" }, "ar"),
      () => getListPage(LIST, 1, { sort: "title" }, "ar"),
      () => getWatchlistHead(200, { sort: "title" }, "ar"),
    ]) {
      m.db.$queryRaw.mockClear();
      await read();
      const [{ text, values }] = raws();
      expect(text).toMatch(/"userId" = \?/);
      expect(text).toContain(BY_TITLE);
      expect(values).toContain("user1");
      expect(values).toContain("ar");
    }
  });
});

describe("what a client sends", () => {
  it("is re-parsed, and nothing is read signed out", async () => {
    await getWatchStatusPage("watched", 1, { q: { not: "x" }, type: {}, sort: "id; DROP" } as never, { not: "a locale" } as never);
    expect(m.db.watchStatus.findMany).toHaveBeenCalledWith({
      where: { userId: "user1", status: "WATCHED" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: 0, take: 20,
    });
    vi.clearAllMocks();
    m.currentUserId.mockResolvedValue(null);
    await expect(getFavorites(undefined, { q: "a", sort: "title" })).resolves.toEqual([]);
    await expect(getWatchlistHead(200, { sort: "title" })).resolves.toEqual([]);
    await expect(getWatchStatusPage("watchlist", 1, { q: "a" })).resolves.toEqual({ items: [], total: 0, pageSize: 20 });
    await expect(getListPage(LIST, 1, { q: "a" })).resolves.toBeNull();
    expect(m.db.$queryRaw).not.toHaveBeenCalled();
  });
});
