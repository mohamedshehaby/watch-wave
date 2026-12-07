"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { Prisma, type CustomListItem } from "@prisma/client";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import {
  LIST_PAGE_SIZE,
  MAX_LIST_ITEMS,
  MAX_LISTS,
  clampListPage,
  listIdSchema,
  listNameKey,
  listNameSchema,
  type ListForTitle,
  type ListSummary,
} from "@/lib/customLists";
import { parseLibraryFind, type LibraryFind } from "@/lib/libraryFind";
import { posterPathSchema, titleSchema } from "@/lib/librarySchemas";
import { findWhere, rowsByTitle } from "@/lib/queries/libraryRows";
import type { LibraryMedia, MediaType, Unauthenticated } from "@/lib/types";

const mediaTypeSchema = z.enum(["movie", "tv"]);
const tmdbIdSchema = z.number().int().positive();
const mediaSchema = z.object({
  mediaType: mediaTypeSchema,
  tmdbId: tmdbIdSchema,
  title: titleSchema,
  posterPath: posterPathSchema,
});
const createSchema = z.object({ name: listNameSchema, add: mediaSchema.optional() });
const renameSchema = z.object({ listId: listIdSchema, name: listNameSchema });
const deleteSchema = z.object({ listId: listIdSchema });
const membershipSchema = mediaSchema.extend({ listId: listIdSchema, member: z.boolean() });
const sharingSchema = z.object({ listId: listIdSchema, enabled: z.boolean() });

const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function createList(input: {
  name: string;
  add?: LibraryMedia;
}): Promise<{ list: { id: string; name: string } } | Unauthenticated | { error: "duplicate" | "limit" }> {
  const { name, add } = createSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  // ponytail: soft cap, a concurrent double-submit can overshoot by one.
  if ((await db.customList.count({ where: { userId } })) >= MAX_LISTS) return { error: "limit" };
  try {
    const list = await db.customList.create({
      data: { userId, name, nameKey: listNameKey(name), ...(add && { items: { create: add } }) },
      select: { id: true, name: true },
    });
    return { list };
  } catch (e) {
    if (isDuplicate(e)) return { error: "duplicate" };
    throw e;
  }
}

export async function renameList(input: {
  listId: string;
  name: string;
}): Promise<{ name: string } | Unauthenticated | { error: "duplicate" | "notFound" }> {
  const { listId, name } = renameSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  try {
    const { count } = await db.customList.updateMany({
      where: { id: listId, userId },
      data: { name, nameKey: listNameKey(name) },
    });
    return count ? { name } : { error: "notFound" };
  } catch (e) {
    if (isDuplicate(e)) return { error: "duplicate" };
    throw e;
  }
}

export async function deleteList(input: { listId: string }): Promise<{ ok: true } | Unauthenticated> {
  const { listId } = deleteSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  await db.customList.deleteMany({ where: { id: listId, userId } });
  return { ok: true };
}

export async function setListMembership(
  input: LibraryMedia & { listId: string; member: boolean },
): Promise<{ member: boolean } | Unauthenticated | { error: "limit" | "notFound" }> {
  const { listId, member, ...media } = membershipSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  // Items carry no userId: ownership is always proven through the list.
  const list = await db.customList.findFirst({
    where: { id: listId, userId },
    select: { _count: { select: { items: true } } },
  });
  if (!list) return { error: "notFound" };

  if (!member) {
    await db.customListItem.deleteMany({
      where: { listId, mediaType: media.mediaType, tmdbId: media.tmdbId, list: { userId } },
    });
    return { member: false };
  }

  const key = { listId_mediaType_tmdbId: { listId, mediaType: media.mediaType, tmdbId: media.tmdbId } };
  if (list._count.items >= MAX_LIST_ITEMS) {
    const existing = await db.customListItem.findUnique({ where: key, select: { id: true } });
    if (!existing) return { error: "limit" };
  }
  try {
    await db.$transaction([
      db.customListItem.upsert({
        where: key,
        create: { listId, ...media },
        update: { title: media.title, posterPath: media.posterPath },
      }),
      // Adding counts as touching the list, so /lists sorts it first.
      db.customList.updateMany({ where: { id: listId, userId }, data: { updatedAt: new Date() } }),
    ]);
  } catch (e) {
    // A concurrent add of the same title won the insert race: the title is in the list either way.
    if (!isDuplicate(e)) throw e;
  }
  return { member: true };
}

/**
 * Turns the list's public link (/l/<token>) on or off. On mints 32 random bytes only when the list has no
 * token, so a double submit never mints two and both answers carry the stored one; off clears it, and the
 * link 404s on the next request. Off then on gives a new link: an old copy never comes back.
 * updateMany sets @updatedAt, so a list you share or unshare moves to the top of /lists, like any edit.
 */
export async function setListSharing(input: {
  listId: string;
  enabled: boolean;
}): Promise<{ token: string | null } | Unauthenticated | { error: "notFound" }> {
  const { listId, enabled } = sharingSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  const where = { id: listId, userId };
  if (!enabled) {
    const { count } = await db.customList.updateMany({ where, data: { shareToken: null } });
    return count ? { token: null } : { error: "notFound" };
  }
  await db.customList.updateMany({
    where: { ...where, shareToken: null },
    data: { shareToken: randomBytes(32).toString("base64url") },
  });
  const list = await db.customList.findFirst({ where, select: { shareToken: true } });
  return list ? { token: list.shareToken } : { error: "notFound" };
}

export async function getListsForTitle(mediaType: MediaType, tmdbId: number): Promise<ListForTitle[]> {
  const type = mediaTypeSchema.parse(mediaType);
  const id = tmdbIdSchema.parse(tmdbId);
  const userId = await currentUserId();
  if (!userId) return [];

  // Creation order, so toggling never reorders the checklist under the pointer.
  const rows = await db.customList.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      _count: { select: { items: true } },
      items: { where: { mediaType: type, tmdbId: id }, select: { id: true }, take: 1 },
    },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, itemCount: r._count.items, hasTitle: r.items.length > 0 }));
}

export async function getLists(): Promise<ListSummary[]> {
  const userId = await currentUserId();
  if (!userId) return [];

  const rows = await db.customList.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      name: true,
      shareToken: true,
      _count: { select: { items: true } },
      items: { orderBy: [{ addedAt: "desc" }, { id: "desc" }], take: 4, select: { posterPath: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    itemCount: r._count.items,
    posters: r.items.map((i) => i.posterPath),
    shared: r.shareToken !== null,
  }));
}

export async function getListPage(
  listId: string,
  page: number,
  find: LibraryFind = {},
): Promise<{
  list: { id: string; name: string; shareToken: string | null };
  items: CustomListItem[];
  total: number;
  pageSize: number;
} | null> {
  const parsedId = listIdSchema.safeParse(listId);
  if (!parsedId.success) return null;
  const safePage = clampListPage(page);
  const safeFind = parseLibraryFind(find);
  const userId = await currentUserId();
  if (!userId) return null;

  const list = await db.customList.findFirst({
    where: { id: parsedId.data, userId },
    select: { id: true, name: true, shareToken: true },
  });
  if (!list) return null;

  const where = { listId: list.id, list: { userId }, ...findWhere(safeFind) };
  const slice = { skip: (safePage - 1) * LIST_PAGE_SIZE, take: LIST_PAGE_SIZE };
  const dir = safeFind.sort === "oldest" ? "asc" : "desc";
  const [items, total] = await Promise.all([
    safeFind.sort === "title"
      ? rowsByTitle<CustomListItem>(
          Prisma.sql`"CustomListItem" WHERE "listId" = (SELECT "id" FROM "CustomList" WHERE "id" = ${list.id} AND "userId" = ${userId})`,
          safeFind,
          slice,
        )
      : db.customListItem.findMany({ where, orderBy: [{ addedAt: dir }, { id: dir }], ...slice }),
    db.customListItem.count({ where }),
  ]);
  return { list, items, total, pageSize: LIST_PAGE_SIZE };
}
