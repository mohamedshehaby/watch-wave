"use server";

import { z } from "zod";
import { Prisma, type TitleNote } from "@prisma/client";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { posterPathSchema, titleSchema } from "@/lib/librarySchemas";
import { NOTE_MAX, cleanNote, cleanNotesQuery, type StoredNote } from "@/lib/notes";
import { containsPattern, titleMatches } from "@/lib/queries/libraryRows";
import { rememberTitleNames } from "@/lib/titleNames";
import type { LibraryMedia, Unauthenticated } from "@/lib/types";

const PAGE_SIZE = 20;
// Far past any real library; keeps the OFFSET a valid integer for whatever ?page= says.
const MAX_PAGE = 100_000;

const keySchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.number().int().positive().max(2147483647), // Postgres INTEGER
});
// toWellFormed: a lone surrogate is not valid UTF-8, so the database driver would throw on it.
const textSchema = z.string().transform((s) => cleanNote(s).toWellFormed());
const noteSchema = keySchema.extend({
  title: textSchema.pipe(titleSchema).transform((s) => s.toWellFormed()), // again: the cut can halve an emoji
  posterPath: posterPathSchema,
  body: textSchema,
  expectedUserId: z.string(),
  // A date as text or null, nothing else: an object reaching the `where` below would be a Prisma filter.
  expectedUpdatedAt: z.iso.datetime().nullable(),
});
const pageSchema = z
  .number()
  .catch(1)
  .transform((p) => Math.min(Math.max(1, Math.floor(p)), MAX_PAGE));
const querySchema = z.string().catch("").transform((q) => cleanNotesQuery(q).toWellFormed());

const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Nothing was written: the note is not the one the editor opened with. `body` and `updatedAt` are the stored note's. */
export type NoteConflict = { error: "conflict" } & StoredNote;

/**
 * Saves the user's note on a title; an empty one deletes it. Too long is refused, never cut.
 * `expectedUserId` is who the editor was opened as. It is only compared with the session (another account may
 * have signed in from another tab since); every query uses the session's id.
 * `expectedUpdatedAt` is the note's version when the editor opened (null: there was none). The note is written
 * only if it still has that version, and the write itself checks it (a conditional updateMany or deleteMany,
 * or a create the unique key refuses), never a read before it. Otherwise nothing is written and the answer is
 * `conflict` with the stored note. A save answers the new version.
 */
export async function setNote(
  input: LibraryMedia & { body: string; expectedUserId: string; expectedUpdatedAt: string | null },
): Promise<StoredNote | Unauthenticated | { error: "tooLong" } | NoteConflict> {
  const { body, expectedUserId, expectedUpdatedAt, ...media } = noteSchema.parse(input);
  if (body.length > NOTE_MAX) return { error: "tooLong" };
  const userId = await currentUserId();
  if (!userId || userId !== expectedUserId) return { error: "unauthenticated" };

  const { mediaType, tmdbId, title, posterPath } = media;
  const own = { userId, mediaType, tmdbId };
  const expected = expectedUpdatedAt ? new Date(expectedUpdatedAt) : null;
  const saved = (at: Date | null): StoredNote => ({ body: body || null, updatedAt: at?.toISOString() ?? null });
  // Only a note that was written stores the title's names: a refused save and a delete store nothing.
  const written = (at: Date): StoredNote => {
    rememberTitleNames([media]);
    return saved(at);
  };

  if (expected && body) {
    // Later than the version it replaces even when this server's clock is not, so a version is never reused.
    const updatedAt = new Date(Math.max(Date.now(), expected.getTime() + 1));
    const { count } = await db.titleNote.updateMany({
      where: { ...own, updatedAt: expected },
      data: { title, posterPath, body, updatedAt },
    });
    if (count) return written(updatedAt);
  } else if (expected) {
    const { count } = await db.titleNote.deleteMany({ where: { ...own, updatedAt: expected } });
    if (count) return saved(null);
  } else if (body) {
    try {
      const created = await db.titleNote.create({ data: { ...own, title, posterPath, body }, select: { updatedAt: true } });
      return written(created.updatedAt);
    } catch (e) {
      if (!isDuplicate(e)) throw e;
    }
  }

  // The write was refused, or there was none to make (no note expected, an empty one sent): what is stored now.
  const stored = await db.titleNote.findUnique({
    where: { userId_mediaType_tmdbId: own },
    select: { body: true, updatedAt: true },
  });
  if (!stored && !expected && !body) return saved(null);
  return { error: "conflict", body: stored?.body ?? null, updatedAt: stored?.updatedAt.toISOString() ?? null };
}

export type NoteRow = Pick<TitleNote, "mediaType" | "tmdbId" | "title" | "posterPath" | "body" | "updatedAt">;

/**
 * One page of the user's notes, newest edited first; `q` matches the text or the title, ignoring case: the stored
 * title or TMDB's in any language (titleMatches, the library pages' rule). Without `q` it is two Prisma queries.
 */
export async function getNotesPage(
  page: number,
  q?: string,
): Promise<{ items: NoteRow[]; total: number; pageSize: number }> {
  const safePage = pageSchema.parse(page);
  const query = querySchema.parse(q);
  const userId = await currentUserId();
  if (!userId) return { items: [], total: 0, pageSize: PAGE_SIZE };

  const skip = (safePage - 1) * PAGE_SIZE;
  if (query) {
    const matching = Prisma.sql`"TitleNote" r WHERE r."userId" = ${userId} AND (${titleMatches(query)} OR r."body" ILIKE ${containsPattern(query)})`;
    const [items, [{ total }]] = await Promise.all([
      db.$queryRaw<NoteRow[]>`
        SELECT r."mediaType", r."tmdbId", r."title", r."posterPath", r."body", r."updatedAt" FROM ${matching}
        ORDER BY r."updatedAt" DESC, r."id" DESC LIMIT ${PAGE_SIZE}::bigint OFFSET ${skip}::bigint`,
      db.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS "total" FROM ${matching}`,
    ]);
    return { items, total, pageSize: PAGE_SIZE };
  }
  const [items, total] = await Promise.all([
    db.titleNote.findMany({
      where: { userId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip,
      take: PAGE_SIZE,
      select: { mediaType: true, tmdbId: true, title: true, posterPath: true, body: true, updatedAt: true },
    }),
    db.titleNote.count({ where: { userId } }),
  ]);
  return { items, total, pageSize: PAGE_SIZE };
}
