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
  title: textSchema.pipe(titleSchema),
  posterPath: posterPathSchema,
  body: textSchema,
});
const pageSchema = z
  .number()
  .catch(1)
  .transform((p) => Math.min(Math.max(1, Math.floor(p)), MAX_PAGE));
const querySchema = z.string().catch("").transform((q) => cleanNotesQuery(q).toWellFormed());

/** Saves the user's note on a title; an empty one deletes it. Too long is refused, never cut. */
export async function setNote(
  input: LibraryMedia & { body: string },
): Promise<{ body: string | null } | Unauthenticated | { error: "tooLong" }> {
  const { body, ...media } = noteSchema.parse(input);
  if (body.length > NOTE_MAX) return { error: "tooLong" };
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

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

/** Null without a note, signed out, and for a malformed key (no read at all). */
export async function getNote(mediaType: MediaType, tmdbId: number): Promise<string | null> {
  const key = keySchema.safeParse({ mediaType, tmdbId });
  if (!key.success) return null;
  const userId = await currentUserId();
  if (!userId) return null;

  const row = await db.titleNote.findUnique({
    where: { userId_mediaType_tmdbId: { userId, ...key.data } },
    select: { body: true },
  });
  return row?.body ?? null;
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
