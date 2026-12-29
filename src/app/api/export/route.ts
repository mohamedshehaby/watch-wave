import { currentUserId } from "@/lib/auth/currentUserId";
import { allowExport } from "@/lib/authTokens";
import db from "@/lib/db";
import { RECENT_MAX } from "@/lib/types";
import { todayIso } from "@/lib/utils";

export const dynamic = "force-dynamic";

const UNCACHED = { "Cache-Control": "no-store" };

const titled = (row: { mediaType: string; tmdbId: number; title: string; posterPath: string | null }) => ({
  mediaType: row.mediaType,
  tmdbId: row.tmdbId,
  title: row.title,
  posterPath: row.posterPath,
});

const watchStates = (userId: string, status: "WATCHLIST" | "WATCHED") =>
  db.watchStatus.findMany({
    where: { userId, status },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: { mediaType: true, tmdbId: true, title: true, posterPath: true, updatedAt: true },
  });

/**
 * One entry per section of the file, in file order: each reads only `userId`'s rows (narrow select) and maps
 * them to the exported fields by name, so an internal id, userId, nameKey or share token never reaches the
 * file. To export a new table, add an entry. Field additions keep `version` 1; a rename or removal bumps it.
 * Left out on purpose: EpisodeNotice (the new-episode email job's record of what it sent: bookkeeping, not
 * something the user made) and the auth tables. route.test.ts lists them, and fails for a table in neither.
 */
const SECTIONS = {
  account: async (userId: string) => {
    const [user, feed, profile] = await Promise.all([
      db.user.findUnique({
        where: { id: userId }, select: { name: true, email: true, createdAt: true, watchRegion: true, watchProviderIds: true },
      }),
      db.calendarFeed.findUnique({ where: { userId }, select: { userId: true } }),
      db.publicProfile.findUnique({ where: { userId }, select: { userId: true } }),
    ]);
    return (
      user && {
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
        watchRegion: user.watchRegion,
        watchProviderIds: user.watchProviderIds,
        // Like a list's `shared`: the file says a calendar link exists, never the link (it is a capability).
        calendarFeed: feed !== null,
        // The same for the public profile: whether it is on, never its link.
        publicProfile: profile !== null,
      }
    );
  },
  // null: nothing saved, the defaults apply.
  preferences: async (userId: string) => {
    const row = await db.userPreferences.findUnique({
      where: { userId },
      select: {
        language: true, startPage: true, movieGenreIds: true, tvGenreIds: true, hideSpoilers: true, emailNewEpisodes: true,
      },
    });
    return (
      row && {
        language: row.language,
        startPage: row.startPage,
        movieGenreIds: row.movieGenreIds,
        tvGenreIds: row.tvGenreIds,
        hideSpoilers: row.hideSpoilers,
        emailNewEpisodes: row.emailNewEpisodes,
      }
    );
  },
  ratings: async (userId: string) =>
    (
      await db.rating.findMany({
        where: { userId },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        select: { mediaType: true, tmdbId: true, title: true, posterPath: true, value: true, updatedAt: true },
      })
    ).map((r) => ({ ...titled(r), rating: r.value, ratedAt: r.updatedAt })),
  watchlist: async (userId: string) =>
    (await watchStates(userId, "WATCHLIST")).map((w) => ({ ...titled(w), addedAt: w.updatedAt })),
  watched: async (userId: string) =>
    (await watchStates(userId, "WATCHED")).map((w) => ({ ...titled(w), watchedAt: w.updatedAt })),
  favorites: async (userId: string) =>
    (
      await db.favorite.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { mediaType: true, tmdbId: true, title: true, posterPath: true, createdAt: true },
      })
    ).map((f) => ({ ...titled(f), addedAt: f.createdAt })),
  lists: async (userId: string) =>
    (
      await db.customList.findMany({
        where: { userId },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        select: {
          name: true,
          shareToken: true,
          createdAt: true,
          updatedAt: true,
          items: {
            orderBy: [{ addedAt: "desc" }, { id: "desc" }],
            select: { mediaType: true, tmdbId: true, title: true, posterPath: true, addedAt: true },
          },
        },
      })
    ).map((l) => ({
      name: l.name,
      // The token is a capability (it opens /l/<token>), so the file says a list is shared without the link.
      shared: l.shareToken !== null,
      createdAt: l.createdAt,
      updatedAt: l.updatedAt,
      items: l.items.map((i) => ({ ...titled(i), addedAt: i.addedAt })),
    })),
  notes: async (userId: string) =>
    (
      await db.titleNote.findMany({
        where: { userId },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        select: { mediaType: true, tmdbId: true, title: true, posterPath: true, body: true, createdAt: true, updatedAt: true },
      })
    ).map((n) => ({ ...titled(n), note: n.body, createdAt: n.createdAt, updatedAt: n.updatedAt })),
  following: async (userId: string) =>
    (
      await db.personFollow.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { personId: true, name: true, profilePath: true, knownForDepartment: true, createdAt: true },
      })
    ).map((p) => ({
      personId: p.personId,
      name: p.name,
      profilePath: p.profilePath,
      knownForDepartment: p.knownForDepartment,
      followedAt: p.createdAt,
    })),
  episodes: async (userId: string) =>
    (
      await db.episodeWatch.findMany({
        where: { userId },
        orderBy: [{ showId: "asc" }, { seasonNumber: "asc" }, { episodeNumber: "asc" }],
        select: { showId: true, seasonNumber: true, episodeNumber: true, watchedAt: true },
      })
    ).map((e) => ({ showId: e.showId, seasonNumber: e.seasonNumber, episodeNumber: e.episodeNumber, watchedAt: e.watchedAt })),
  recentlyViewed: async (userId: string) =>
    (
      await db.recentView.findMany({
        where: { userId },
        orderBy: { viewedAt: "desc" },
        take: RECENT_MAX,
        select: { mediaType: true, tmdbId: true, summary: true, viewedAt: true },
      })
    ).map((v) => {
      const summary = v.summary as { title?: unknown } | null;
      const title = typeof summary === "object" && summary !== null && typeof summary.title === "string" ? summary.title : null;
      return { mediaType: v.mediaType, tmdbId: v.tmdbId, title, viewedAt: v.viewedAt };
    }),
};

/**
 * The signed-in user's whole library as one JSON download ("Download your data"). 401 signed out, 429 past
 * the export throttle, 403 for a cross-site or same-site request (`Sec-Fetch-Site`); every error is JSON and `no-store`. Everything is read before the first byte, so a
 * failure is a clean 500, never a truncated file. The body is streamed: a heavy library passes Vercel's
 * 4.5 MB cap for buffered responses.
 * ponytail: whole tables are read into memory; page with a cursor if one account ever holds hundreds of
 * thousands of rows.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    // A cross-site navigation would save the user's file and spend their export quota; no header (older
    // browsers, a script) is allowed.
    const site = request.headers.get("sec-fetch-site");
    if (site !== null && site !== "same-origin" && site !== "none") {
      return Response.json({ error: "forbidden" }, { status: 403, headers: UNCACHED });
    }
    const userId = await currentUserId();
    if (!userId) return Response.json({ error: "unauthenticated" }, { status: 401, headers: UNCACHED });
    if (!(await allowExport(userId))) return Response.json({ error: "rateLimited" }, { status: 429, headers: UNCACHED });

    const now = new Date();
    const sections = await Promise.all(
      Object.entries(SECTIONS).map(async ([name, read]) => [name, await read(userId)] as const),
    );
    const file = { format: "watch-wave-library", version: 1, exportedAt: now, ...Object.fromEntries(sections) };
    return new Response(new Blob([JSON.stringify(file)]).stream(), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="watch-wave-${todayIso(now)}.json"`,
        // Neither the browser nor Vercel's CDN may keep a copy: the file holds the email and the whole history.
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("/api/export failed", error);
    return Response.json({ error: "internal" }, { status: 500, headers: UNCACHED });
  }
}
