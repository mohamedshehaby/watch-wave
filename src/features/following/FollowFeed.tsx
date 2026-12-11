import Image from "next/image";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { localized } from "@/i18n/server";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import { buildFollowFeed, monthLabel, reasonsLine, type FeedItem, type FollowedPerson } from "@/lib/follows";
import { mapSettled } from "@/lib/tmdb/details";
import { posterUrl } from "@/lib/tmdb/images";
import { getPersonCredits } from "@/lib/tmdb/people";
import { airDateLabel } from "@/lib/upcoming";
import { todayIso } from "@/lib/utils";

/** One section; consecutive rows in one month sit under one month label. Renders nothing when empty. */
function Section({ title, items }: { title: string; items: FeedItem[] }) {
  const locale = useLocale();
  if (items.length === 0) return null;
  const months: FeedItem[][] = [];
  for (const item of items) {
    const month = months[months.length - 1];
    if (month?.[0].date.slice(0, 7) === item.date.slice(0, 7)) month.push(item);
    else months.push([item]);
  }

  return (
    <section data-following-section className="flex flex-col gap-4">
      <Heading as="h2">{title}</Heading>
      {months.map((month) => (
        <div key={month[0].date.slice(0, 7)} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-white/60">{monthLabel(month[0].date)}</h3>
          <ul className="flex flex-col gap-2">
            {month.map((item) => {
              const src = posterUrl(item.posterPath, "w92");
              const movie = item.mediaType === "movie";
              return (
                <li key={`${item.mediaType}:${item.id}`}>
                  <Link
                    href={movie ? paths.movieDetails(item.id) : paths.seriesDetails(item.id)}
                    className="flex items-center gap-4 rounded-[14px] bg-[#27272a]/40 p-2 pr-4 text-foreground transition hover:bg-[#27272a]"
                  >
                    <div className="relative h-[69px] w-[46px] shrink-0 overflow-hidden rounded-[8px] bg-[#27272a]">
                      {src && <Image fill sizes="46px" alt="" className="object-cover" src={src} />}
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium text-white/90">{item.title}</span>
                      <span className="truncate text-xs text-white/60">
                        {`${movie ? "Movie" : "Series"} · ${airDateLabel(item.date, locale)}`}
                      </span>
                      <span className="truncate text-xs text-white/60">{reasonsLine(item.reasons)}</span>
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

/**
 * Recently released and Coming soon from the given people's TMDB credits (24h cache, shared with the
 * person page). A failed person is skipped with one warning; when every lookup failed the feed says so
 * instead of claiming nothing is new, and the people list below it still renders.
 */
async function FollowFeed({ people, watched }: { people: FollowedPerson[]; watched: string[] }) {
  // ponytail: reads each person's whole credit list (about 0.75 KB a credit) from the shared 24h cache; if
  // the page gets slow, or before any home row uses it, cache each person's in-window credits only.
  const loaded = await mapSettled(people, (p) => getPersonCredits(p.personId), (p) => `following person ${p.personId}`);

  if (people.length > 0 && loaded.length === 0) {
    const retryHref = await localized(paths.following());
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center text-white/60">
        <p>Could not load new releases right now.</p>
        {/* A full load: a client navigation could be served from the router cache. */}
        <a href={retryHref} className="text-sm text-white underline-offset-4 hover:underline">
          Try again
        </a>
      </div>
    );
  }

  const { recent, soon } = buildFollowFeed(
    loaded.map(({ item, value }) => ({ person: item, credits: value })),
    new Set(watched),
    todayIso(),
  );
  if (recent.length + soon.length === 0) {
    return <p className="py-12 text-center text-white/60">Nothing new or coming up from the people you follow.</p>;
  }
  return (
    <>
      <Section title="Recently released" items={recent} />
      <Section title="Coming soon" items={soon} />
    </>
  );
}

export default FollowFeed;
