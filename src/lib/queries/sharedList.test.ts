import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  currentUserId: vi.fn(),
  list: { findUnique: vi.fn(), findFirst: vi.fn() },
  item: { findMany: vi.fn() },
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({ default: { customList: m.list, customListItem: m.item } }));

import { getSharedList, getSharedListPage } from "@/lib/queries/sharedList";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB"; // 43 base64url chars
const LIST = "cjld2cjxh0000qzrmn831i7rn";
const MALFORMED = ["", "x", TOKEN.slice(1), `${TOKEN}A`, `${TOKEN.slice(1)}/`, `${TOKEN.slice(1)}=`, undefined as unknown as string];
const dbMocks = () => [...Object.values(m.list), ...Object.values(m.item)];

beforeEach(() => {
  vi.clearAllMocks();
  m.currentUserId.mockResolvedValue(null);
  m.item.findMany.mockResolvedValue([]);
});

describe("getSharedList", () => {
  it.each(MALFORMED)("returns null for the malformed token %j without a query", async (token) => {
    await expect(getSharedList(token)).resolves.toBeNull();
    for (const fn of dbMocks()) expect(fn).not.toHaveBeenCalled();
  });

  it("returns null for an unknown or revoked token", async () => {
    m.list.findUnique.mockResolvedValue(null);
    await expect(getSharedList(TOKEN)).resolves.toBeNull();
  });

  it("looks the list up by token alone and selects only its name, size and newest poster", async () => {
    m.list.findUnique.mockResolvedValue({ name: "Weekend picks", _count: { items: 21 }, items: [{ posterPath: "/p.jpg" }] });
    const list = await getSharedList(TOKEN);
    expect(list).toEqual({ name: "Weekend picks", total: 21, posterPath: "/p.jpg" });
    expect(m.list.findUnique).toHaveBeenCalledWith({
      where: { shareToken: TOKEN },
      select: {
        name: true,
        _count: { select: { items: true } },
        items: { orderBy: [{ addedAt: "desc" }, { id: "desc" }], take: 1, select: { posterPath: true } },
      },
    });
    // Nothing about the owner, the list's id or its timestamps is read, so nothing can leak.
    expect(JSON.stringify(m.list.findUnique.mock.calls[0][0])).not.toMatch(/userId|nameKey|createdAt|updatedAt|"id":true/);
    expect(m.currentUserId).not.toHaveBeenCalled();
  });

  it("has no poster for an empty list", async () => {
    m.list.findUnique.mockResolvedValue({ name: "Empty", _count: { items: 0 }, items: [] });
    await expect(getSharedList(TOKEN)).resolves.toEqual({ name: "Empty", total: 0, posterPath: null });
  });

  it("lets a database error through (the page shows its error boundary)", async () => {
    m.list.findUnique.mockRejectedValue(new Error("db down"));
    await expect(getSharedList(TOKEN)).rejects.toThrow("db down");
  });
});

describe("getSharedListPage", () => {
  const itemsQuery = (skip: number) => ({
    where: { list: { shareToken: TOKEN } },
    orderBy: [{ addedAt: "desc" }, { id: "desc" }],
    skip,
    take: 20,
    select: { mediaType: true, tmdbId: true },
  });

  it.each(MALFORMED)("is empty for the malformed token %j without a query or a session read", async (token) => {
    await expect(getSharedListPage(token, 1)).resolves.toEqual({ items: [], ownListId: null });
    for (const fn of [...dbMocks(), m.currentUserId]) expect(fn).not.toHaveBeenCalled();
  });

  it("signed out: one page of titles scoped by the token, newest first, and no owner lookup", async () => {
    m.item.findMany.mockResolvedValue([{ mediaType: "movie", tmdbId: 1 }]);
    await expect(getSharedListPage(TOKEN, 2)).resolves.toEqual({ items: [{ mediaType: "movie", tmdbId: 1 }], ownListId: null });
    expect(m.item.findMany).toHaveBeenCalledWith(itemsQuery(20));
    expect(m.list.findFirst).not.toHaveBeenCalled();
  });

  it("signed in but not the owner: no list id", async () => {
    m.currentUserId.mockResolvedValue("stranger");
    m.list.findFirst.mockResolvedValue(null);
    await expect(getSharedListPage(TOKEN, 1)).resolves.toEqual({ items: [], ownListId: null });
    expect(m.list.findFirst).toHaveBeenCalledWith({ where: { shareToken: TOKEN, userId: "stranger" }, select: { id: true } });
  });

  it("signed in as the owner: the list's id, proven by the where clause rather than by reading userId", async () => {
    m.currentUserId.mockResolvedValue("owner");
    m.list.findFirst.mockResolvedValue({ id: LIST });
    await expect(getSharedListPage(TOKEN, 1)).resolves.toEqual({ items: [], ownListId: LIST });
    expect(m.list.findFirst).toHaveBeenCalledWith({ where: { shareToken: TOKEN, userId: "owner" }, select: { id: true } });
  });

  it("clamps the page like the owner's list page (bad -> 1, at most 25)", async () => {
    await getSharedListPage(TOKEN, 0);
    await getSharedListPage(TOKEN, 1e9);
    expect(m.item.findMany).toHaveBeenNthCalledWith(1, itemsQuery(0));
    expect(m.item.findMany).toHaveBeenNthCalledWith(2, itemsQuery(480));
  });
});
