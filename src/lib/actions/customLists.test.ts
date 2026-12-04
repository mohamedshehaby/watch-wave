import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const m = vi.hoisted(() => ({
  currentUserId: vi.fn(),
  list: {
    count: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  item: {
    upsert: vi.fn(),
    deleteMany: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
  },
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({
  default: { customList: m.list, customListItem: m.item, $transaction: m.transaction },
}));

import {
  createList,
  deleteList,
  getListPage,
  getLists,
  getListsForTitle,
  renameList,
  setListMembership,
  setListSharing,
} from "@/lib/actions/customLists";

const LIST = "cjld2cjxh0000qzrmn831i7rn";
const media = { mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" } as const;
const p2002 = () => new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "6" });
const allMocks = () => [...Object.values(m.list), ...Object.values(m.item), m.transaction];

beforeEach(() => {
  vi.clearAllMocks();
  m.currentUserId.mockResolvedValue("user1");
  m.transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
  m.list.count.mockResolvedValue(0);
  m.list.create.mockResolvedValue({ id: LIST, name: "Weekend picks" });
  m.list.updateMany.mockResolvedValue({ count: 1 });
  m.list.deleteMany.mockResolvedValue({ count: 1 });
  m.list.findFirst.mockResolvedValue({ id: LIST, name: "Weekend picks", _count: { items: 3 } });
  m.item.upsert.mockResolvedValue({});
  m.item.deleteMany.mockResolvedValue({ count: 1 });
});

describe("signed out", () => {
  beforeEach(() => m.currentUserId.mockResolvedValue(null));

  it("mutations answer unauthenticated without touching the db", async () => {
    const u = { error: "unauthenticated" };
    await expect(createList({ name: "A" })).resolves.toEqual(u);
    await expect(renameList({ listId: LIST, name: "A" })).resolves.toEqual(u);
    await expect(deleteList({ listId: LIST })).resolves.toEqual(u);
    await expect(setListMembership({ listId: LIST, member: true, ...media })).resolves.toEqual(u);
    await expect(setListSharing({ listId: LIST, enabled: true })).resolves.toEqual(u);
    await expect(setListSharing({ listId: LIST, enabled: false })).resolves.toEqual(u);
    for (const fn of allMocks()) expect(fn).not.toHaveBeenCalled();
  });

  it("reads answer an empty result without touching the db", async () => {
    await expect(getListsForTitle("movie", 969681)).resolves.toEqual([]);
    await expect(getLists()).resolves.toEqual([]);
    await expect(getListPage(LIST, 1)).resolves.toBeNull();
    for (const fn of allMocks()) expect(fn).not.toHaveBeenCalled();
  });
});

describe("input is parsed before the session is read", () => {
  it.each([
    ["blank name", () => createList({ name: "   " })],
    ["61-char name", () => createList({ name: "x".repeat(61) })],
    ["bad add media", () => createList({ name: "A", add: { ...media, tmdbId: 0 } })],
    ["rename with a non-cuid id", () => renameList({ listId: "1", name: "A" })],
    ["rename to blank", () => renameList({ listId: LIST, name: "" })],
    ["delete with a non-cuid id", () => deleteList({ listId: "../x" })],
    ["membership with empty title", () => setListMembership({ listId: LIST, member: true, ...media, title: "" })],
    ["membership with a person", () => setListMembership({ listId: LIST, member: true, ...media, mediaType: "person" as "movie" })],
    ["membership with a non-boolean member", () => setListMembership({ listId: LIST, member: "yes" as unknown as boolean, ...media })],
    ["sharing with a non-cuid id", () => setListSharing({ listId: "../x", enabled: true })],
    ["sharing with a non-boolean enabled", () => setListSharing({ listId: LIST, enabled: "yes" as unknown as boolean })],
  ])("%s throws", async (_n, call) => {
    m.currentUserId.mockResolvedValue(null);
    await expect(call()).rejects.toThrow();
    expect(m.currentUserId).not.toHaveBeenCalled();
  });
});

describe("createList", () => {
  it("creates a trimmed list with a lower-cased nameKey scoped to the user", async () => {
    await expect(createList({ name: "  Weekend Picks " })).resolves.toEqual({ list: { id: LIST, name: "Weekend picks" } });
    expect(m.list.count).toHaveBeenCalledWith({ where: { userId: "user1" } });
    expect(m.list.create).toHaveBeenCalledWith({
      data: { userId: "user1", name: "Weekend Picks", nameKey: "weekend picks" },
      select: { id: true, name: true },
    });
  });

  it("normalises the name and keys a 60-char name whose lower case is longer (İ)", async () => {
    const name = "\u0130".repeat(60);
    await createList({ name });
    expect(m.list.create).toHaveBeenCalledWith({
      data: { userId: "user1", name, nameKey: name.toLowerCase() },
      select: { id: true, name: true },
    });
    expect(name.toLowerCase().length).toBe(120);
  });

  it("collapses whitespace and NFKC-normalises before writing", async () => {
    await createList({ name: " Cafe\u0301   Club " });
    expect(m.list.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ name: "Caf\u00e9 Club", nameKey: "caf\u00e9 club" }) }),
    );
  });

  it("can add the current title to the new list in the same write", async () => {
    await createList({ name: "A", add: { ...media, posterPath: "https://x/y.jpg", title: "x".repeat(301) } });
    expect(m.list.create).toHaveBeenCalledWith({
      data: {
        userId: "user1",
        name: "A",
        nameKey: "a",
        items: { create: { mediaType: "movie", tmdbId: 969681, title: "x".repeat(300), posterPath: null } },
      },
      select: { id: true, name: true },
    });
  });

  it("answers limit at 50 lists without creating", async () => {
    m.list.count.mockResolvedValue(50);
    await expect(createList({ name: "A" })).resolves.toEqual({ error: "limit" });
    expect(m.list.create).not.toHaveBeenCalled();
  });

  it("allows the 50th list", async () => {
    m.list.count.mockResolvedValue(49);
    await expect(createList({ name: "A" })).resolves.toHaveProperty("list");
  });

  it("maps a unique violation to duplicate", async () => {
    m.list.create.mockRejectedValue(p2002());
    await expect(createList({ name: "weekend PICKS" })).resolves.toEqual({ error: "duplicate" });
  });

  it("rethrows any other error", async () => {
    m.list.create.mockRejectedValue(new Error("db down"));
    await expect(createList({ name: "A" })).rejects.toThrow("db down");
  });
});

describe("renameList", () => {
  it("updates only the user's own list and returns the trimmed name", async () => {
    await expect(renameList({ listId: LIST, name: " Horror " })).resolves.toEqual({ name: "Horror" });
    expect(m.list.updateMany).toHaveBeenCalledWith({
      where: { id: LIST, userId: "user1" },
      data: { name: "Horror", nameKey: "horror" },
    });
  });

  it("answers notFound for another user's (or a missing) list", async () => {
    m.list.updateMany.mockResolvedValue({ count: 0 });
    await expect(renameList({ listId: LIST, name: "A" })).resolves.toEqual({ error: "notFound" });
  });

  it("maps a unique violation to duplicate", async () => {
    m.list.updateMany.mockRejectedValue(p2002());
    await expect(renameList({ listId: LIST, name: "A" })).resolves.toEqual({ error: "duplicate" });
  });
});

describe("deleteList", () => {
  it("deletes scoped by user and is idempotent", async () => {
    m.list.deleteMany.mockResolvedValue({ count: 0 });
    await expect(deleteList({ listId: LIST })).resolves.toEqual({ ok: true });
    expect(m.list.deleteMany).toHaveBeenCalledWith({ where: { id: LIST, userId: "user1" } });
  });
});

describe("setListMembership", () => {
  const key = { listId_mediaType_tmdbId: { listId: LIST, mediaType: "movie", tmdbId: 969681 } };

  it("checks ownership through the user's id first", async () => {
    await setListMembership({ listId: LIST, member: true, ...media });
    expect(m.list.findFirst).toHaveBeenCalledWith({
      where: { id: LIST, userId: "user1" },
      select: { _count: { select: { items: true } } },
    });
  });

  it("answers notFound for another user's list and writes nothing", async () => {
    m.list.findFirst.mockResolvedValue(null);
    await expect(setListMembership({ listId: LIST, member: true, ...media })).resolves.toEqual({ error: "notFound" });
    await expect(setListMembership({ listId: LIST, member: false, ...media })).resolves.toEqual({ error: "notFound" });
    expect(m.item.upsert).not.toHaveBeenCalled();
    expect(m.item.deleteMany).not.toHaveBeenCalled();
    expect(m.transaction).not.toHaveBeenCalled();
  });

  it("adds idempotently (upsert refreshes title/poster) and bumps the list's updatedAt", async () => {
    await expect(setListMembership({ listId: LIST, member: true, ...media })).resolves.toEqual({ member: true });
    expect(m.item.upsert).toHaveBeenCalledWith({
      where: key,
      create: { listId: LIST, mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" },
      update: { title: "T", posterPath: "/p.jpg" },
    });
    expect(m.list.updateMany).toHaveBeenCalledWith({
      where: { id: LIST, userId: "user1" },
      data: { updatedAt: expect.any(Date) },
    });
    expect(m.transaction).toHaveBeenCalledTimes(1);
  });

  it("a concurrent add that loses the unique race still answers member: true", async () => {
    m.transaction.mockRejectedValue(p2002());
    await expect(setListMembership({ listId: LIST, member: true, ...media })).resolves.toEqual({ member: true });
  });

  it("rethrows any other write error", async () => {
    m.transaction.mockRejectedValue(new Error("db down"));
    await expect(setListMembership({ listId: LIST, member: true, ...media })).rejects.toThrow("db down");
  });

  it("answers limit when a full list does not already hold the title", async () => {
    m.list.findFirst.mockResolvedValue({ _count: { items: 500 } });
    m.item.findUnique.mockResolvedValue(null);
    await expect(setListMembership({ listId: LIST, member: true, ...media })).resolves.toEqual({ error: "limit" });
    expect(m.item.findUnique).toHaveBeenCalledWith({ where: key, select: { id: true } });
    expect(m.item.upsert).not.toHaveBeenCalled();
  });

  it("re-adding a title already in a full list is not a limit error", async () => {
    m.list.findFirst.mockResolvedValue({ _count: { items: 500 } });
    m.item.findUnique.mockResolvedValue({ id: "i1" });
    await expect(setListMembership({ listId: LIST, member: true, ...media })).resolves.toEqual({ member: true });
  });

  it("allows the 500th item", async () => {
    m.list.findFirst.mockResolvedValue({ _count: { items: 499 } });
    await expect(setListMembership({ listId: LIST, member: true, ...media })).resolves.toEqual({ member: true });
    expect(m.item.findUnique).not.toHaveBeenCalled();
  });

  it("removes scoped through the list owner, even with an out-of-bounds title and poster", async () => {
    await expect(
      setListMembership({ listId: LIST, member: false, ...media, title: "x".repeat(400), posterPath: "/a/b.jpg" }),
    ).resolves.toEqual({ member: false });
    expect(m.item.deleteMany).toHaveBeenCalledWith({
      where: { listId: LIST, mediaType: "movie", tmdbId: 969681, list: { userId: "user1" } },
    });
    expect(m.item.upsert).not.toHaveBeenCalled();
  });
});

describe("setListSharing", () => {
  const TOKEN = /^[A-Za-z0-9_-]{43}$/;
  const written = (call = 0) => m.list.updateMany.mock.calls[call][0];

  it("on: mints a 43-char base64url token only for the user's unshared list, then reads back the stored one", async () => {
    m.list.findFirst.mockImplementation(async () => ({ shareToken: written().data.shareToken }));
    const result = await setListSharing({ listId: LIST, enabled: true });
    expect(written()).toEqual({ where: { id: LIST, userId: "user1", shareToken: null }, data: { shareToken: expect.stringMatching(TOKEN) } });
    expect(m.list.findFirst).toHaveBeenCalledWith({ where: { id: LIST, userId: "user1" }, select: { shareToken: true } });
    expect(result).toEqual({ token: written().data.shareToken });
  });

  it("on again is idempotent: the existing token is returned, never replaced", async () => {
    m.list.updateMany.mockResolvedValue({ count: 0 });
    m.list.findFirst.mockResolvedValue({ shareToken: "existing-token" });
    await expect(setListSharing({ listId: LIST, enabled: true })).resolves.toEqual({ token: "existing-token" });
  });

  it("mints a fresh random token each time a list goes from off to on", async () => {
    m.list.findFirst.mockResolvedValue({ shareToken: "x" });
    await setListSharing({ listId: LIST, enabled: true });
    await setListSharing({ listId: LIST, enabled: true });
    expect(written(0).data.shareToken).not.toBe(written(1).data.shareToken);
  });

  it("off: clears the token of the user's own list", async () => {
    await expect(setListSharing({ listId: LIST, enabled: false })).resolves.toEqual({ token: null });
    expect(m.list.updateMany).toHaveBeenCalledWith({ where: { id: LIST, userId: "user1" }, data: { shareToken: null } });
    expect(m.list.findFirst).not.toHaveBeenCalled();
  });

  it("answers notFound for another user's (or a missing) list, on or off", async () => {
    m.list.updateMany.mockResolvedValue({ count: 0 });
    m.list.findFirst.mockResolvedValue(null);
    await expect(setListSharing({ listId: LIST, enabled: true })).resolves.toEqual({ error: "notFound" });
    await expect(setListSharing({ listId: LIST, enabled: false })).resolves.toEqual({ error: "notFound" });
  });
});

describe("getListsForTitle", () => {
  it("returns every list of the user with its count and whether it holds the title", async () => {
    m.list.findMany.mockResolvedValue([
      { id: "a", name: "A", _count: { items: 2 }, items: [{ id: "i" }] },
      { id: "b", name: "B", _count: { items: 0 }, items: [] },
    ]);
    await expect(getListsForTitle("tv", 51025)).resolves.toEqual([
      { id: "a", name: "A", itemCount: 2, hasTitle: true },
      { id: "b", name: "B", itemCount: 0, hasTitle: false },
    ]);
    expect(m.list.findMany).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        _count: { select: { items: true } },
        items: { where: { mediaType: "tv", tmdbId: 51025 }, select: { id: true }, take: 1 },
      },
    });
  });

  it("rejects a bad media type or id", async () => {
    await expect(getListsForTitle("person" as "movie", 1)).rejects.toThrow();
    await expect(getListsForTitle("movie", -1)).rejects.toThrow();
  });
});

describe("getLists", () => {
  it("returns the user's lists, last touched first, with up to 4 newest posters and whether each is shared", async () => {
    m.list.findMany.mockResolvedValue([
      { id: "a", name: "A", shareToken: "t".repeat(43), _count: { items: 5 }, items: [{ posterPath: "/1.jpg" }, { posterPath: null }] },
      { id: "b", name: "B", shareToken: null, _count: { items: 0 }, items: [] },
    ]);
    // Only a boolean leaves the server: the token itself is not part of the index.
    await expect(getLists()).resolves.toEqual([
      { id: "a", name: "A", itemCount: 5, posters: ["/1.jpg", null], shared: true },
      { id: "b", name: "B", itemCount: 0, posters: [], shared: false },
    ]);
    expect(m.list.findMany).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        name: true,
        shareToken: true,
        _count: { select: { items: true } },
        items: { orderBy: [{ addedAt: "desc" }, { id: "desc" }], take: 4, select: { posterPath: true } },
      },
    });
  });
});

describe("getListPage", () => {
  it("returns null for a malformed id without touching the db", async () => {
    await expect(getListPage("not-a-cuid", 1)).resolves.toBeNull();
    expect(m.currentUserId).not.toHaveBeenCalled();
    expect(m.list.findFirst).not.toHaveBeenCalled();
  });

  it("returns null for another user's list", async () => {
    m.list.findFirst.mockResolvedValue(null);
    await expect(getListPage(LIST, 1)).resolves.toBeNull();
    expect(m.list.findFirst).toHaveBeenCalledWith({
      where: { id: LIST, userId: "user1" },
      select: { id: true, name: true, shareToken: true },
    });
    expect(m.item.findMany).not.toHaveBeenCalled();
  });

  it("returns a page of items newest first, scoped through the owner, with the list's share token", async () => {
    m.list.findFirst.mockResolvedValue({ id: LIST, name: "A", shareToken: "tok" });
    m.item.findMany.mockResolvedValue([{ id: "i1" }]);
    m.item.count.mockResolvedValue(21);
    await expect(getListPage(LIST, 2)).resolves.toEqual({
      list: { id: LIST, name: "A", shareToken: "tok" },
      items: [{ id: "i1" }],
      total: 21,
      pageSize: 20,
    });
    const where = { listId: LIST, list: { userId: "user1" } };
    expect(m.item.findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ addedAt: "desc" }, { id: "desc" }],
      skip: 20,
      take: 20,
    });
    expect(m.item.count).toHaveBeenCalledWith({ where });
  });

  it("clamps the page to the last page a full list can have (25)", async () => {
    m.list.findFirst.mockResolvedValue({ id: LIST, name: "A" });
    m.item.findMany.mockResolvedValue([]);
    m.item.count.mockResolvedValue(0);
    await getListPage(LIST, 1e9);
    expect(m.item.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 480, take: 20 }));
  });

  it("treats a bad page as page 1", async () => {
    m.list.findFirst.mockResolvedValue({ id: LIST, name: "A" });
    m.item.findMany.mockResolvedValue([]);
    m.item.count.mockResolvedValue(0);
    await getListPage(LIST, 0);
    expect(m.item.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 0 }));
  });
});
