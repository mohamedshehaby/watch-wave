"use server";

import { z } from "zod";
import type { TitleNote } from "@prisma/client";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { posterPathSchema, titleSchema } from "@/lib/librarySchemas";
import { NOTE_MAX, cleanNote, cleanNotesQuery } from "@/lib/notes";
import type { LibraryMedia, MediaType, Unauthenticated } from "@/lib/types";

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
});
const pageSchema = z
  .number()
  .catch(1)
  .transform((p) => Math.min(Math.max(1, Math.floor(p)), MAX_PAGE));
const querySchema = z.string().catch("").transform((q) => cleanNotesQuery(q).toWellFormed());

/**
 * Saves the user's note on a title; an empty one deletes it. Too long is refused, never cut.
 * `expectedUserId` is who the editor was opened as. It is only compared with the session (another account may
 * have signed in from another tab since); every query uses the session's id.
 */
export async function setNote(
  input: LibraryMedia & { body: string; expectedUserId: string },
): Promise<{ body: string | null } | Unauthenticated | { error: "tooLong" }> {
  const { body, expectedUserId, ...media } = noteSchema.parse(input);
  if (body.length > NOTE_MAX) return { error: "tooLong" };
  const userId = await currentUserId();
  if (!userId || userId !== expectedUserId) return { error: "unauthenticated" };

  const { mediaType, tmdbId, title, posterPath } = media;
  if (!body) {
    await db.titleNote.deleteMany({ where: { userId, mediaType, tmdbId } });
    return { body: null };
  }
  await db.titleNote.upsert({
    where: { userId_mediaType_tmdbId: { userId, mediaType, tmdbId } },
    create: { userId, ...media, body },
    update: { title, posterPath, body },
  });
  return { body };
}

/**
 * A null body means there is no note. Signed out, or signed in as anyone but `expectedUserId` (see setNote), is
 * an error instead of the usual empty answer: "no note" would invite the user to write over the one they have.
 */
export async function getNote(
  mediaType: MediaType,
  tmdbId: number,
  expectedUserId: string,
): Promise<{ body: string | null } | Unauthenticated> {
  const key = keySchema.safeParse({ mediaType, tmdbId });
  if (!key.success) return { body: null };
  const userId = await currentUserId();
  if (!userId || userId !== expectedUserId) return { error: "unauthenticated" };

  const row = await db.titleNote.findUnique({
    where: { userId_mediaType_tmdbId: { userId, ...key.data } },
    select: { body: true },
  });
  return { body: row?.body ?? null };
}

export type NoteRow = Pick<TitleNote, "mediaType" | "tmdbId" | "title" | "posterPath" | "body" | "updatedAt">;

/** One page of the user's notes, newest edited first; `q` matches the title or the text, ignoring case. */
export async function getNotesPage(
  page: number,
  q?: string,
): Promise<{ items: NoteRow[]; total: number; pageSize: number }> {
  const safePage = pageSchema.parse(page);
  const query = querySchema.parse(q);
  const userId = await currentUserId();
  if (!userId) return { items: [], total: 0, pageSize: PAGE_SIZE };

  // Prisma's `contains` is an ILIKE that leaves the pattern characters live, so escape them.
  const match = { contains: query.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  const where = query ? { userId, OR: [{ title: match }, { body: match }] } : { userId };
  const [items, total] = await Promise.all([
    db.titleNote.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: (safePage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: { mediaType: true, tmdbId: true, title: true, posterPath: true, body: true, updatedAt: true },
    }),
    db.titleNote.count({ where }),
  ]);
  return { items, total, pageSize: PAGE_SIZE };
}
