import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import Container from "@/components/Container";
import Heading from "@/components/Heading";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import YearSelect from "@/features/stats/YearSelect";
import { getHistoryPage } from "@/lib/actions/history";
import {
  buildHistoryDays,
  entryHref,
  episodesLabel,
  HISTORY_DAYS,
  historyDayLabel,
  moreLabel,
  parseHistoryYear,
  type HistoryEntry,
} from "@/lib/history";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { yearOptions } from "@/lib/stats";
import { mapSettled } from "@/lib/tmdb/details";
import { posterUrl } from "@/lib/tmdb/images";
import { getTvShowDetails } from "@/lib/tmdb/series";

const TITLE = "text-3xl font-bold text-white drop-shadow-xl md:text-5xl";
const PANEL = "flex flex-col items-center gap-4 rounded-[14px] bg-surface px-6 py-16 text-center";
const BUTTON = "rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90";
const UNKNOWN_SERIES = "Unknown series";

type Show = { title: string; posterPath: string | null };

function Entry({ entry, show }: { entry: HistoryEntry; show?: Show }) {
  const isTitle = entry.kind === "title";
  const title = isTitle ? entry.title : (show?.title ?? UNKNOWN_SERIES);
  const src = posterUrl(isTitle ? entry.posterPath : (show?.posterPath ?? null), "w92");
  return (
    <li
      data-history-entry={isTitle ? `${entry.mediaType}:${entry.tmdbId}` : `episodes:${entry.showId}`}
      className="flex items-center gap-4 rounded-[14px] bg-[#27272a]/40 p-3"
    >
      <div className="relative h-[69px] w-[46px] shrink-0 overflow-hidden rounded-[8px] bg-[#27272a]">
        {src && <Image fill sizes="46px" alt="" className="object-cover" src={src} />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col wrap-anywhere">
        <Link href={entryHref(entry)} className="self-start font-medium text-white underline-offset-4 hover:underline">
          {title}
        </Link>
        <span className="text-xs text-white/60">
          {isTitle ? (entry.mediaType === "movie" ? "Movie" : "Series") : episodesLabel(entry)}
        </span>
      </div>
    </li>
  );
}

/**
 * /history: what the user marked as watched, as a diary of UTC days. Database only, except the names and
 * posters of the page's episode rows (EpisodeWatch stores neither): one cached TMDB lookup per distinct show
 * on the page, through the usual pool; a failed lookup leaves that row as "Unknown series".
 */
async function HistoryView({ year: rawYear, page }: { year?: string | string[]; page: number }) {
  const user = await getCurrentUser();
  if (!user) redirect(paths.auth());

  const currentYear = new Date().getUTCFullYear();
  const year = parseHistoryYear(rawYear, currentYear);
  const pathYear = year === "all" ? undefined : year;
  const { counts, titles, shows, totalDays, oldest } = await getHistoryPage(page, year);

  if (oldest === null) {
    return (
      <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
        <h1 className={TITLE}>Your history</h1>
        <div className={PANEL}>
          <p className="text-white/80">Mark a movie, a series or an episode as watched to start your history.</p>
          <Link className={BUTTON} href={paths.trending()}>
            Browse trending titles
          </Link>
        </div>
      </Container>
    );
  }

  const pages = Math.ceil(totalDays / HISTORY_DAYS);
  if (counts.length === 0 && totalDays > 0) redirect(paths.history({ year: pathYear, page: pages }));

  const showIds = Array.from(new Set(shows.map((s) => s.showId)));
  const details = await mapSettled(showIds, getTvShowDetails, (id) => `history tv:${id}`);
  const showById = new Map(details.map(({ item, value }) => [item, { title: value.title, posterPath: value.posterPath }]));

  // The current year down to the oldest with history; a valid ?year= older than that still gets its option.
  const years = yearOptions(oldest, currentYear);
  if (year !== "all" && !years.includes(year)) years.push(year);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className={TITLE}>Your history</h1>
          <p className="text-sm text-muted">Based on when you marked titles as watched.</p>
        </div>
        <YearSelect value={String(year)} years={years} currentYear={currentYear} route="history" />
      </header>

      {totalDays === 0 ? (
        <div className={PANEL}>
          <p className="text-white/80">{`Nothing marked in ${year}.`}</p>
          <Link className={BUTTON} href={paths.history()}>
            See all time
          </Link>
        </div>
      ) : (
        <>
          {buildHistoryDays(counts, titles, shows).map(({ day, entries, more }) => (
            <section key={day} data-history-day={day} className="flex flex-col gap-3">
              <Heading as="h2">{historyDayLabel(day)}</Heading>
              <ul className="flex flex-col gap-3">
                {entries.map((entry) => (
                  <Entry
                    key={entry.kind === "title" ? `${entry.mediaType}:${entry.tmdbId}` : `episodes:${entry.showId}`}
                    entry={entry}
                    show={entry.kind === "episodes" ? showById.get(entry.showId) : undefined}
                  />
                ))}
              </ul>
              {more > 0 && <p className="text-sm text-muted">{moreLabel(more)}</p>}
            </section>
          ))}
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Container>
  );
}

export default HistoryView;
