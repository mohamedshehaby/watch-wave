import { paths } from "@/app/paths";
import { buildCalendar } from "@/lib/calendarFeed";
import { siteUrl } from "@/lib/metadata";
import { calendarFeedUserId } from "@/lib/queries/calendarFeed";
import { followedShowIds, watchedAmong } from "@/lib/queries/followedShows";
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
// "Keep the copy you have and ask again in an hour": an empty or half-empty 200 would delete events.
const unavailable = () => new Response(null, { status: 503, headers: { ...HEADERS, "Retry-After": "3600" } });

/**
 * A user's upcoming episodes as an iCalendar file, for anyone holding their private link: the airings
 * /upcoming shows, and nothing that names the user. A malformed, unknown or revoked token is the same empty
 * 404. A show that fails to load is left out, but only while at least half of them loaded: fewer, or any other
 * failure, is an empty 503 with Retry-After, so a calendar app keeps the copy it has instead of dropping events.
 * Every database read is bounded: at most MAX_SHOWS rows per followed-show source, then only the candidate
 * episodes (each show's last and next airing), never the user's whole watch history.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const { token } = await params;
    const userId = await calendarFeedUserId(token);
    if (!userId) return bare(404);

    const ids = await followedShowIds(userId, MAX_SHOWS);
    const details = await getDetailsSettled(ids.map((tmdbId) => ({ mediaType: "tv" as const, tmdbId })), "calendar feed");
    if (details.length * 2 < ids.length) return unavailable();

    const shows = details.flatMap(({ media }) => (media.mediaType === "tv" ? [media] : []));
    const watched = await watchedAmong(
      userId,
      shows.flatMap((show) =>
        [show.lastEpisode, show.nextEpisode].flatMap((e) =>
          e ? [{ showId: show.id, seasonNumber: e.seasonNumber, episodeNumber: e.episodeNumber }] : [],
        ),
      ),
    );

    const origin = siteUrl();
    const body = buildCalendar({
      shows,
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
    return unavailable();
  }
}
