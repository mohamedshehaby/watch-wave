import { paths } from "@/app/paths";
import { buildCalendar } from "@/lib/calendarFeed";
import { siteUrl } from "@/lib/metadata";
import { calendarFeedUserId } from "@/lib/queries/calendarFeed";
import { followedShowIds, watchedEpisodeKeys } from "@/lib/queries/followedShows";
import { getDetailsSettled } from "@/lib/tmdb/details";
import { MAX_SHOWS } from "@/lib/upcoming";

export const dynamic = "force-dynamic";

// On every answer, errors included. The URL is a capability: no cache may keep the file (turning the feed
// off or resetting the link must work on the next request), no index may list it, no Referer may carry it.
const HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const bare = (status: number) => new Response(null, { status, headers: HEADERS });

/**
 * A user's upcoming episodes as an iCalendar file, for anyone holding their private link: the airings
 * /upcoming shows, and nothing that names the user. A malformed, unknown or revoked token is the same empty
 * 404. One show failing to load is left out; every show failing, or any other failure, is an empty 503, so a
 * calendar app keeps the copy it has instead of emptying the calendar.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const { token } = await params;
    const userId = await calendarFeedUserId(token);
    if (!userId) return bare(404);

    const ids = await followedShowIds(userId, MAX_SHOWS);
    const [details, watched] = await Promise.all([
      getDetailsSettled(ids.map((tmdbId) => ({ mediaType: "tv" as const, tmdbId })), "calendar feed"),
      watchedEpisodeKeys(userId, ids),
    ]);
    if (ids.length > 0 && details.length === 0) return bare(503);

    const origin = siteUrl();
    const body = buildCalendar({
      shows: details.flatMap(({ media }) => (media.mediaType === "tv" ? [media] : [])),
      watchedKeys: new Set(watched),
      now: new Date(),
      episodeUrl: (e) => `${origin}${paths.episode(e.showId, e.seasonNumber, e.episodeNumber)}`,
    });
    return new Response(body, {
      headers: {
        ...HEADERS,
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="watch-wave-episodes.ics"',
      },
    });
  } catch (error) {
    // Name and code only: a Prisma error's message can quote the query, and the query holds the token.
    const { name, code } = (error ?? {}) as { name?: string; code?: string };
    console.error("/cal failed", { name, code });
    return bare(503);
  }
}
