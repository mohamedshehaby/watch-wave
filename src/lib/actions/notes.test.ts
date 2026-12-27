import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const m = vi.hoisted(() => ({
  currentUserId: vi.fn(),
  queryRaw: vi.fn(),
  note: { upsert: vi.fn(), deleteMany: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn() },
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({ default: { titleNote: m.note, $queryRaw: m.queryRaw } }));

import { getNotesPage, setNote } from "@/lib/actions/notes";

const media = { mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/p.jpg" } as const;
const key = { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 603 } };
const untouched = () => {
  for (const fn of [...Object.values(m.note), m.queryRaw]) expect(fn).not.toHaveBeenCalled();
};
/** The SQL text and bound values of every $queryRaw call, in order. */
const raws = () =>
  m.queryRaw.mock.calls.map(([strings, ...values]) => {
    const sql = Prisma.sql(strings as string[], ...(values as Prisma.Sql[]));
    return { text: sql.sql.replace(/\s+/g, " ").trim(), values: sql.values };
  });

beforeEach(() => {
  m.currentUserId.mockResolvedValue("user1");
  m.note.findUnique.mockResolvedValue(null);
  m.note.findMany.mockResolvedValue([]);
  m.note.count.mockResolvedValue(0);
  m.queryRaw.mockResolvedValue([{ total: 0 }]);
});

describe("signed out", () => {
  it("the mutation answers unauthenticated and the page is empty, without touching the db", async () => {
    m.currentUserId.mockResolvedValue(null);
    await expect(setNote({ ...media, expectedUserId: "user1", body: "hi" })).resolves.toEqual({ error: "unauthenticated" });
    await expect(setNote({ ...media, expectedUserId: "user1", body: "" })).resolves.toEqual({ error: "unauthenticated" });
    await expect(getNotesPage(1, "x")).resolves.toEqual({ items: [], total: 0, pageSize: 20 });
    untouched();
  });
});

describe("signed in as someone else than the editor was opened as", () => {
  it("neither saves nor deletes, whatever id the client sends", async () => {
    m.currentUserId.mockResolvedValue("user2");
    await expect(setNote({ ...media, expectedUserId: "user1", body: "private to user1" })).resolves.toEqual({ error: "unauthenticated" });
    await expect(setNote({ ...media, expectedUserId: "user1", body: "" })).resolves.toEqual({ error: "unauthenticated" });
    untouched();
  });
});

describe("setNote", () => {
  it("upserts the user's row with the trimmed text, line breaks kept", async () => {
    await expect(setNote({ ...media, expectedUserId: "user1", body: "  Sam said:\n\n  watch it \n" })).resolves.toEqual({ body: "Sam said:\n\n  watch it" });
    expect(m.note.upsert).toHaveBeenCalledWith({
      where: key,
      create: { userId: "user1", ...media, body: "Sam said:\n\n  watch it" },
      update: { title: "The Matrix", posterPath: "/p.jpg", body: "Sam said:\n\n  watch it" },
    });
  });

  it.each(["", "  \n ", "\0 \0"])("deletes the user's row for an empty note (%j)", async (body) => {
    await expect(setNote({ ...media, expectedUserId: "user1", body })).resolves.toEqual({ body: null });
    expect(m.note.deleteMany).toHaveBeenCalledWith({ where: { userId: "user1", mediaType: "movie", tmdbId: 603 } });
    expect(m.note.upsert).not.toHaveBeenCalled();
  });

  it("takes 2000 characters after trimming and refuses 2001, never cutting", async () => {
    await expect(setNote({ ...media, expectedUserId: "user1", body: ` ${"a".repeat(2000)} ` })).resolves.toEqual({ body: "a".repeat(2000) });
    m.note.upsert.mockClear();
    await expect(setNote({ ...media, expectedUserId: "user1", body: "a".repeat(2001) })).resolves.toEqual({ error: "tooLong" });
    untouched();
  });

  it("never sends Postgres a NUL or a lone surrogate, in the text or the title", async () => {
    await setNote({ ...media, expectedUserId: "user1", title: "The\0 Matrix\ud800", body: "a\0b\udc00" });
    expect(m.note.upsert.mock.calls[0][0].create).toMatchObject({ title: "The Matrix�", body: "ab�" });
  });

  it("repairs a title whose 300-character cut halves an emoji", async () => {
    await setNote({ ...media, expectedUserId: "user1", title: "a".repeat(299) + "🎬", body: "x" });
    expect(m.note.upsert.mock.calls[0][0].create.title).toBe("a".repeat(299) + "\ufffd");
  });

  it.each([
    { mediaType: "person" },
    { tmdbId: 0 },
    { tmdbId: 2147483648 },
    { title: "" },
    { body: 5 },
    { expectedUserId: undefined },
  ])("throws on %j before reading the session", async (bad) => {
    await expect(setNote({ ...media, expectedUserId: "user1", body: "x", ...bad } as never)).rejects.toThrow();
    expect(m.currentUserId).not.toHaveBeenCalled();
  });
});

describe("getNotesPage", () => {
  it("reads 20 of the user's rows, newest edited first, and counts the same set", async () => {
    m.note.count.mockResolvedValue(45);
    await expect(getNotesPage(3)).resolves.toEqual({ items: [], total: 45, pageSize: 20 });
    expect(m.note.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user1" }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: 40, take: 20 }),
    );
    expect(m.note.count).toHaveBeenCalledWith({ where: { userId: "user1" } });
  });

  it("searches the text and the title in either language, ignoring case, with %, _ and \\ literal, scoped to the user", async () => {
    m.queryRaw.mockResolvedValueOnce([{ title: "The Matrix" }]).mockResolvedValueOnce([{ total: 21 }]);
    await expect(getNotesPage(2, " 100%_a\\b\0 ")).resolves.toEqual({ items: [{ title: "The Matrix" }], total: 21, pageSize: 20 });
    // The stored title, TMDB's title in any language (the library pages' rule), or the note itself.
    const matching =
      'FROM "TitleNote" r WHERE r."userId" = ? AND ((r."title" ILIKE ? OR EXISTS ( SELECT 1 FROM "TitleName" n ' +
      'WHERE n."mediaType" = r."mediaType" AND n."tmdbId" = r."tmdbId" AND n."title" ILIKE ?)) OR r."body" ILIKE ?)';
    const pattern = "%100\\%\\_a\\\\b%";
    expect(raws()).toEqual([
      {
        text:
          `SELECT r."mediaType", r."tmdbId", r."title", r."posterPath", r."body", r."updatedAt" ${matching} ` +
          'ORDER BY r."updatedAt" DESC, r."id" DESC LIMIT ?::bigint OFFSET ?::bigint',
        values: ["user1", pattern, pattern, pattern, 20, 20],
      },
      { text: `SELECT count(*)::int AS "total" ${matching}`, values: ["user1", pattern, pattern, pattern] },
    ]);
    expect(m.note.findMany).not.toHaveBeenCalled();
    expect(m.note.count).not.toHaveBeenCalled();
  });

  it("cuts the search at 100 characters without halving an emoji, and treats a blank or odd one as none", async () => {
    await getNotesPage(1, "a".repeat(99) + "🎬🎬");
    expect(raws()[0].values[1]).toBe(`%${"a".repeat(99)}🎬%`);
    m.queryRaw.mockClear();
    await getNotesPage(1, "   ");
    await getNotesPage(1, { not: "" } as never);
    expect(m.note.findMany.mock.calls[0][0].where).toEqual({ userId: "user1" });
    expect(m.note.findMany.mock.calls[1][0].where).toEqual({ userId: "user1" });
    expect(m.queryRaw).not.toHaveBeenCalled();
  });

  it.each([
    [0, 0],
    [-5, 0],
    [Number.NaN, 0],
    ["2" as never, 0],
    [1e300, 99_999 * 20],
  ])("bounds page %s to a skip of %i", async (page, skip) => {
    await getNotesPage(page);
    expect(m.note.findMany.mock.calls[0][0]).toMatchObject({ skip, take: 20 });
  });
});
