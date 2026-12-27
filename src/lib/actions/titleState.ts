"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import type { ListForTitle } from "@/lib/customListLimits";
import db from "@/lib/db";
import { INT4_MAX } from "@/lib/librarySchemas";
import type { StoredNote } from "@/lib/notes";
import type { MediaType, Unauthenticated, WatchStateValue } from "@/lib/types";

const schema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.number().int().positive().max(INT4_MAX),
  expectedUserId: z.string(),
});

export type TitleState = {
  status: WatchStateValue | null;
  rating: number | null;
  /** Every list of the user's, in creation order, so a toggle never reorders the hero checklist. */
  lists: ListForTitle[];
  favorite: boolean;
  /**
   * With its version, which a save sends back (setNote). Refused when the session is not the account the
   * page was opened as: a private note is never shown under another one.
   */
  note: StoredNote | Unauthenticated;
};

/**
 * Everything a detail page's own controls show about one title (watch status, rating, lists, favorite,
 * note), in one call: the session and the user row are read once, then the five reads run together.
 * Null signed out. The controls read it through `loadTitleState` (features/library/titleState.ts) and
 * each takes its own part; nothing else calls it.
 */
export async function getTitleState(
  mediaType: MediaType,
  tmdbId: number,
  expectedUserId: string,
): Promise<TitleState | null> {
  const key = schema.parse({ mediaType, tmdbId, expectedUserId });
  const userId = await currentUserId();
  if (!userId) return null;
  const title = { mediaType: key.mediaType, tmdbId: key.tmdbId };
  const own = { userId_mediaType_tmdbId: { userId, ...title } };

  const [status, rating, lists, favorites, note] = await Promise.all([
    db.watchStatus.findUnique({ where: own, select: { status: true } }),
    db.rating.findUnique({ where: own, select: { value: true } }),
    db.customList.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        _count: { select: { items: true } },
        items: { where: title, select: { id: true }, take: 1 },
      },
    }),
    db.favorite.count({ where: { userId, ...title } }),
    userId === key.expectedUserId
      ? db.titleNote.findUnique({ where: own, select: { body: true, updatedAt: true } })
      : null,
  ]);

  return {
    status: status ? (status.status === "WATCHED" ? "watched" : "watchlist") : null,
    rating: rating?.value ?? null,
    lists: lists.map((l) => ({ id: l.id, name: l.name, itemCount: l._count.items, hasTitle: l.items.length > 0 })),
    favorite: favorites > 0,
    note:
      userId === key.expectedUserId
        ? { body: note?.body ?? null, updatedAt: note?.updatedAt.toISOString() ?? null }
        : { error: "unauthenticated" },
  };
}
