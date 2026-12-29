import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const m = vi.hoisted(() => ({
  currentUserId: vi.fn(),
  queryRaw: vi.fn(),
  note: {
    create: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
  },
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({ default: { titleNote: m.note, $queryRaw: m.queryRaw } }));

import { getNotesPage, setNote } from "@/lib/actions/notes";

const media = { mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/p.jpg" } as const;
const own = { userId: "user1", mediaType: "movie", tmdbId: 603 };
// The version the editor opened with, and a newer one written elsewhere since.
const V1 = "2026-12-20T10:00:00.000Z";
const V2 = "2026-12-21T08:30:00.250Z";
/** A save from an editor opened on no note (`null`) or on the note with that version. */
const save = (body: string, expectedUpdatedAt: string | null = null, more: object = {}) =>
  setNote({ ...media, expectedUserId: "user1", body, expectedUpdatedAt, ...more });
const p2002 = () => new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "6" });
const untouched = () => {
  for (const fn of [...Object.values(m.note), m.queryRaw]) expect(fn).not.toHaveBeenCalled();
};
const writes = [m.note.create, m.note.updateMany, m.note.deleteMany];
const nothingWritten = () => {
  for (const fn of writes) expect(fn).not.toHaveBeenCalled();
};
/** The SQL text and bound values of every $queryRaw call, in order. */
const raws = () =>
  m.queryRaw.mock.calls.map(([strings, ...values]) => {
    const sql = Prisma.sql(strings as string[], ...(values as Prisma.Sql[]));
    return { text: sql.sql.replace(/\s+/g, " ").trim(), values: sql.values };
  });

beforeEach(() => {
  vi.useRealTimers();
  m.currentUserId.mockResolvedValue("user1");
  m.note.create.mockResolvedValue({ updatedAt: new Date(V1) });
  m.note.updateMany.mockResolvedValue({ count: 1 });
  m.note.deleteMany.mockResolvedValue({ count: 1 });
  m.note.findUnique.mockResolvedValue(null);
  m.note.findMany.mockResolvedValue([]);
  m.note.count.mockResolvedValue(0);
  m.queryRaw.mockResolvedValue([{ total: 0 }]);
});

describe("signed out", () => {
  it("the mutation answers unauthenticated and the page is empty, without touching the db", async () => {
    m.currentUserId.mockResolvedValue(null);
    await expect(save("hi")).resolves.toEqual({ error: "unauthenticated" });
    await expect(save("hi", V1)).resolves.toEqual({ error: "unauthenticated" });
    await expect(save("", V1)).resolves.toEqual({ error: "unauthenticated" });
    await expect(getNotesPage(1, "x")).resolves.toEqual({ items: [], total: 0, pageSize: 20 });
    untouched();
  });
});

describe("signed in as someone else than the editor was opened as", () => {
  it("neither saves nor deletes, whatever id the client sends", async () => {
    m.currentUserId.mockResolvedValue("user2");
    await expect(save("private to user1")).resolves.toEqual({ error: "unauthenticated" });
    await expect(save("private to user1", V1)).resolves.toEqual({ error: "unauthenticated" });
    await expect(save("", V1)).resolves.toEqual({ error: "unauthenticated" });
    untouched();
  });
});

describe("setNote", () => {
  it("creates the user's row with the trimmed text, line breaks kept, and answers its version", async () => {
    await expect(save("  Sam said:\n\n  watch it \n")).resolves.toEqual({ body: "Sam said:\n\n  watch it", updatedAt: V1 });
    expect(m.note.create).toHaveBeenCalledExactlyOnceWith({
      data: { ...own, title: "The Matrix", posterPath: "/p.jpg", body: "Sam said:\n\n  watch it" },
      select: { updatedAt: true },
    });
  });

  it("takes 2000 characters after trimming and refuses 2001, never cutting", async () => {
    await expect(save(` ${"a".repeat(2000)} `)).resolves.toEqual({ body: "a".repeat(2000), updatedAt: V1 });
    m.note.create.mockClear();
    await expect(save("a".repeat(2001))).resolves.toEqual({ error: "tooLong" });
    await expect(save("a".repeat(2001), V1)).resolves.toEqual({ error: "tooLong" });
    untouched();
  });

  it("never sends Postgres a NUL or a lone surrogate, in the text or the title", async () => {
    await save("a\0b\udc00", null, { title: "The\0 Matrix\ud800" });
    expect(m.note.create.mock.calls[0][0].data).toMatchObject({ title: "The Matrix\ufffd", body: "ab\ufffd" });
    await save("a\0b\udc00", V1, { title: "The\0 Matrix\ud800" });
    expect(m.note.updateMany.mock.calls[0][0].data).toMatchObject({ title: "The Matrix\ufffd", body: "ab\ufffd" });
  });

  it("repairs a title whose 300-character cut halves an emoji", async () => {
    await save("x", null, { title: "a".repeat(299) + "🎬" });
    expect(m.note.create.mock.calls[0][0].data.title).toBe("a".repeat(299) + "\ufffd");
  });

  it.each([
    { mediaType: "person" },
    { tmdbId: 0 },
    { tmdbId: 2147483648 },
    { title: "" },
    { body: 5 },
    { expectedUserId: undefined },
    { expectedUpdatedAt: undefined },
    { expectedUpdatedAt: "yesterday" },
    { expectedUpdatedAt: 1766224800000 },
    // As a Prisma filter this would match every version.
    { expectedUpdatedAt: { not: null } },
    { expectedUpdatedAt: { gte: V1 } },
  ])("throws on %j before reading the session", async (bad) => {
    await expect(save("x", V1, bad)).rejects.toThrow();
    expect(m.currentUserId).not.toHaveBeenCalled();
    untouched();
  });
});

// Every write carries its own version check, so no save can land on a note the editor never saw.
describe("setNote: the version the editor opened with", () => {
  describe("an edit", () => {
    it("updates only the row that still has that version, in one statement with no read before it", async () => {
      vi.useFakeTimers({ now: new Date(V2) });
      await expect(save("mine", V1)).resolves.toEqual({ body: "mine", updatedAt: V2 });
      expect(m.note.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { ...own, updatedAt: new Date(V1) },
        data: { title: "The Matrix", posterPath: "/p.jpg", body: "mine", updatedAt: new Date(V2) },
      });
      expect(m.note.findUnique).not.toHaveBeenCalled();
      expect(m.note.create).not.toHaveBeenCalled();
    });

    it("answers a version later than the one it replaced even when the server's clock is behind it", async () => {
      vi.useFakeTimers({ now: new Date("2026-12-20T09:59:59.000Z") });
      await expect(save("mine", V1)).resolves.toEqual({ body: "mine", updatedAt: "2026-12-20T10:00:00.001Z" });
    });

    it("writes nothing over a note changed elsewhere, and answers the stored one", async () => {
      m.note.updateMany.mockResolvedValue({ count: 0 });
      m.note.findUnique.mockResolvedValue({ body: "theirs", updatedAt: new Date(V2) });
      await expect(save("mine", V1)).resolves.toEqual({ error: "conflict", body: "theirs", updatedAt: V2 });
      expect(m.note.updateMany).toHaveBeenCalledTimes(1);
      expect(m.note.create).not.toHaveBeenCalled();
      expect(m.note.deleteMany).not.toHaveBeenCalled();
      expect(m.note.findUnique).toHaveBeenCalledExactlyOnceWith({
        where: { userId_mediaType_tmdbId: own },
        select: { body: true, updatedAt: true },
      });
    });

    it("does not bring back a note deleted elsewhere", async () => {
      m.note.updateMany.mockResolvedValue({ count: 0 });
      await expect(save("mine", V1)).resolves.toEqual({ error: "conflict", body: null, updatedAt: null });
      expect(m.note.create).not.toHaveBeenCalled();
    });
  });

  describe("a first note", () => {
    it("creates without reading first, so the unique key is what refuses a second one", async () => {
      await save("mine");
      expect(m.note.create).toHaveBeenCalledTimes(1);
      expect(m.note.findUnique).not.toHaveBeenCalled();
      expect(m.note.updateMany).not.toHaveBeenCalled();
    });

    it("writes nothing over a note added elsewhere meanwhile, and answers the stored one", async () => {
      m.note.create.mockRejectedValue(p2002());
      m.note.findUnique.mockResolvedValue({ body: "theirs", updatedAt: new Date(V2) });
      await expect(save("mine")).resolves.toEqual({ error: "conflict", body: "theirs", updatedAt: V2 });
      expect(m.note.updateMany).not.toHaveBeenCalled();
      expect(m.note.deleteMany).not.toHaveBeenCalled();
    });

    it("lets any other database error through", async () => {
      m.note.create.mockRejectedValue(new Error("connection lost"));
      await expect(save("mine")).rejects.toThrow("connection lost");
      expect(m.note.findUnique).not.toHaveBeenCalled();
    });
  });

  describe("a delete", () => {
    it.each(["", "  \n ", "\0 \0"])("deletes only the row that still has that version (%j)", async (body) => {
      await expect(save(body, V1)).resolves.toEqual({ body: null, updatedAt: null });
      expect(m.note.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { ...own, updatedAt: new Date(V1) } });
      expect(m.note.findUnique).not.toHaveBeenCalled();
      expect(m.note.updateMany).not.toHaveBeenCalled();
      expect(m.note.create).not.toHaveBeenCalled();
    });

    it("does not delete a note changed elsewhere, and answers the stored one", async () => {
      m.note.deleteMany.mockResolvedValue({ count: 0 });
      m.note.findUnique.mockResolvedValue({ body: "theirs", updatedAt: new Date(V2) });
      await expect(save("", V1)).resolves.toEqual({ error: "conflict", body: "theirs", updatedAt: V2 });
      expect(m.note.deleteMany).toHaveBeenCalledTimes(1);
    });

    it("says so when the note was already deleted elsewhere", async () => {
      m.note.deleteMany.mockResolvedValue({ count: 0 });
      await expect(save("", V1)).resolves.toEqual({ error: "conflict", body: null, updatedAt: null });
    });
  });

  describe("an empty note where none was expected", () => {
    it("has nothing to write", async () => {
      await expect(save("")).resolves.toEqual({ body: null, updatedAt: null });
      nothingWritten();
    });

    it("does not delete a note added elsewhere meanwhile, and answers the stored one", async () => {
      m.note.findUnique.mockResolvedValue({ body: "theirs", updatedAt: new Date(V2) });
      await expect(save("")).resolves.toEqual({ error: "conflict", body: "theirs", updatedAt: V2 });
      nothingWritten();
    });
  });

  it("saving with the version a conflict answered goes through", async () => {
    m.note.updateMany.mockResolvedValueOnce({ count: 0 });
    m.note.findUnique.mockResolvedValue({ body: "theirs", updatedAt: new Date(V2) });
    const refused = await save("mine", V1);
    if (!("error" in refused) || refused.error !== "conflict") throw new Error("expected a conflict");
    await expect(save("mine", refused.updatedAt)).resolves.toMatchObject({ body: "mine" });
    expect(m.note.updateMany.mock.calls[1][0].where).toEqual({ ...own, updatedAt: new Date(V2) });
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
