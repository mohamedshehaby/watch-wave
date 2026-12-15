import { cache } from "react";
import { currentUserId } from "@/lib/auth/currentUserId";
import { isWellFormedToken } from "@/lib/authTokens";
import db from "@/lib/db";

// The public read behind /u/<token>. Deliberately not a "use server" file, so not a callable server action.
// The token is checked before any query (Prisma reads `token: undefined` as "no filter"). The owner's id
// scopes the reads but never leaves this file: the page gets the name, four counts and stored title and
// poster snapshots, never the email, image, id or anything else. No TMDB call: the page is anonymous and
// uncached, so it costs one token lookup plus six indexed reads (and the session read for isOwner).

/** How many titles each row shows. */
export const PROFILE_ROW = 12;
/** The lowest rating the "Top rated" row shows. */
export const PROFILE_TOP_MIN = 8;


/** A public profile, or null for a malformed, unknown or revoked token. */
export const getPublicProfile = cache(async (token: string) => {
  if (!isWellFormedToken(token)) return null;
  const row = await db.publicProfile.findUnique({
    where: { token },
    select: { userId: true, user: { select: { name: true } } },
  });
  if (!row) return null;
  const { userId } = row;
  const watched = { userId, status: "WATCHED" } as const;
  const title = { mediaType: true, tmdbId: true, title: true, posterPath: true } as const;

  const [movies, series, episodes, ratings, topRated, recent, viewer] = await Promise.all([
    db.watchStatus.count({ where: { ...watched, mediaType: "movie" } }),
    db.watchStatus.count({ where: { ...watched, mediaType: "tv" } }),
    db.episodeWatch.count({ where: { userId } }),
    db.rating.count({ where: { userId } }),
    db.rating.findMany({
      where: { userId, value: { gte: PROFILE_TOP_MIN } },
      orderBy: [{ value: "desc" }, { updatedAt: "desc" }],
      take: PROFILE_ROW,
      select: { ...title, value: true },
    }),
    // Titles only: episodes would be spoilers, and they store no title.
    db.watchStatus.findMany({ where: watched, orderBy: { updatedAt: "desc" }, take: PROFILE_ROW, select: title }),
    currentUserId(),
  ]);

  return {
    name: row.user.name,
    // Compared here, so the page learns only whether the visitor is the owner, never who the owner is.
    isOwner: viewer === userId,
    counts: { movies, series, episodes, ratings },
    topRated,
    recent,
  };
});

export type PublicProfile = NonNullable<Awaited<ReturnType<typeof getPublicProfile>>>;
