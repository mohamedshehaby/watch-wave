import { cache } from "react";
import { currentUserId } from "@/lib/auth/currentUserId";
import { isWellFormedToken } from "@/lib/authTokens";
import { LIST_PAGE_SIZE, clampListPage } from "@/lib/customLists";
import db from "@/lib/db";

// The public reads behind /l/<token>. Deliberately not a "use server" file, so neither function is a callable
// server action. Each validates the token before any query (Prisma reads `shareToken: undefined` as "no
// filter") and selects only what the page renders: never userId, nameKey, timestamps or any other list.

/** A shared list's name, size and newest poster; null for a malformed, unknown or revoked token. */
export const getSharedList = cache(async (token: string) => {
  if (!isWellFormedToken(token)) return null;
  const list = await db.customList.findUnique({
    where: { shareToken: token },
    select: {
      name: true,
      _count: { select: { items: true } },
      items: { orderBy: [{ addedAt: "desc" }, { id: "desc" }], take: 1, select: { posterPath: true } },
    },
  });
  return list && { name: list.name, total: list._count.items, posterPath: list.items[0]?.posterPath ?? null };
});

/** One page of the shared list's titles, newest first, plus the list's id only when its owner is signed in. */
export async function getSharedListPage(token: string, page: number) {
  if (!isWellFormedToken(token)) return { items: [], ownListId: null };
  const userId = await currentUserId();
  const [items, own] = await Promise.all([
    db.customListItem.findMany({
      where: { list: { shareToken: token } },
      orderBy: [{ addedAt: "desc" }, { id: "desc" }],
      skip: (clampListPage(page) - 1) * LIST_PAGE_SIZE,
      take: LIST_PAGE_SIZE,
      select: { mediaType: true, tmdbId: true },
    }),
    // Ownership is proven by the where clause; the owner's id is never read.
    userId ? db.customList.findFirst({ where: { shareToken: token, userId }, select: { id: true } }) : null,
  ]);
  return { items, ownListId: own?.id ?? null };
}
