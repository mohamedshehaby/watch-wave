import React from "react";
import { useLocale } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import CalendarFeedControl from "@/features/upcoming/CalendarFeedControl";
import { getCalendarFeed } from "@/lib/actions/calendarFeed";
import { getFollowedShowIds, getWatchedEpisodeKeys } from "@/lib/actions/upcoming";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getDetailsSettled } from "@/lib/tmdb/details";
import { posterUrl } from "@/lib/tmdb/images";
import { MAX_SHOWS, airDateLabel, groupUpcoming, watchedKey, type UpcomingEpisode } from "@/lib/upcoming";
import { todayIso } from "@/lib/utils";

/** One section; consecutive rows sharing a date sit under one date label. Renders nothing when empty. */
function Section({ title, episodes }: { title: string; episodes: UpcomingEpisode[] }) {
  const locale = useLocale();
  if (episodes.length === 0) return null;
  const days: UpcomingEpisode[][] = [];
  for (const e of episodes) {
    const day = days[days.length - 1];
    if (day?.[0].airDate === e.airDate) day.push(e);
    else days.push([e]);
  }

  return (
    <section data-upcoming-section className="flex flex-col gap-4">
      <Heading as="h2">{title}</Heading>
      {days.map((day) => (
        <div key={day[0].airDate} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-white/60">{airDateLabel(day[0].airDate, locale)}</h3>
          <ul className="flex flex-col gap-2">
            {day.map((e) => {
              const src = posterUrl(e.posterPath, "w92");
              return (
                <li key={watchedKey(e.showId, e.seasonNumber, e.episodeNumber)}>
                  <Link
                    href={paths.episode(e.showId, e.seasonNumber, e.episodeNumber)}
                    className="flex items-center gap-4 rounded-[14px] bg-[#27272a]/40 p-2 pr-4 text-foreground transition hover:bg-[#27272a]"
                  >
                    <div className="relative h-[69px] w-[46px] shrink-0 overflow-hidden rounded-[8px] bg-[#27272a]">
                      {src && <Image fill sizes="46px" alt="" className="object-cover" src={src} />}
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium text-white/90">{e.showTitle}</span>
                      <span className="truncate text-xs text-white/60">
                        {`S${e.seasonNumber} · E${e.episodeNumber}${e.name ? ` — ${e.name}` : ""}`}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

async function UpcomingView() {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  // One more id than is checked, only to know whether to say the list was capped.
  const followed = await getFollowedShowIds(MAX_SHOWS + 1);
  const ids = followed.slice(0, MAX_SHOWS);
  const [details, watched, feed] = await Promise.all([
    getDetailsSettled(ids.map((tmdbId) => ({ mediaType: "tv", tmdbId })), "upcoming"),
    getWatchedEpisodeKeys(ids),
    // Optional: if the calendar link's state cannot be read, the page renders without the control.
    getCalendarFeed().catch((error: unknown) => {
      console.warn("upcoming: could not read the calendar feed state", (error as { name?: string } | null)?.name);
      return null;
    }),
  ]);
  // Every lookup failed (a TMDB outage): error.tsx offers "Try again" instead of claiming nothing is new.
  if (ids.length > 0 && details.length === 0) throw new Error("Could not load any followed series");
  const shows = details.flatMap(({ media }) => (media.mediaType === "tv" ? [media] : []));
  const { recent, thisWeek, later } = groupUpcoming(shows, new Set(watched), todayIso());

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Upcoming episodes</h1>
      {feed && <CalendarFeedControl token={feed.token} />}
      {recent.length + thisWeek.length + later.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center text-white/60">
          <p>Nothing new or upcoming for the series you follow.</p>
          <p className="flex gap-6 text-sm">
            <Link href={paths.series()} className="text-white underline-offset-4 hover:underline">
              Browse series
            </Link>
            <Link href={paths.watchlist()} className="text-white underline-offset-4 hover:underline">
              Your watchlist
            </Link>
          </p>
        </div>
      ) : (
        <>
          <Section title="Recently aired" episodes={recent} />
          <Section title="This week" episodes={thisWeek} />
          <Section title="Later" episodes={later} />
        </>
      )}
      {followed.length > MAX_SHOWS && (
        <p className="text-sm text-white/50">{`Showing your ${MAX_SHOWS} most recently active series.`}</p>
      )}
    </Container>
  );
}

export default UpcomingView;
