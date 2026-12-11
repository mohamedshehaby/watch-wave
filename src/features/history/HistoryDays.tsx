import Image from "next/image";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  entryHref,
  episodesLabel,
  historyDayLabel,
  moreLabel,
  type HistoryDay,
  type HistoryEntry,
} from "@/lib/history";
import { mapSettled } from "@/lib/tmdb/details";
import { posterUrl } from "@/lib/tmdb/images";
import { getTvShowDetails } from "@/lib/tmdb/series";

const UNKNOWN_SERIES = "Unknown series";
/** A show past the page's lookup cap: its name was never asked for. */
const UNNAMED_SERIES = "Series";

type Show = { title: string; posterPath: string | null };
/** Looked-up shows by id; `null` = the lookup failed, absent = past the cap. */
export type ShowNames = Map<number, Show | null>;

const entryKey = (entry: HistoryEntry) =>
  entry.kind === "title" ? `${entry.mediaType}:${entry.tmdbId}` : `episodes:${entry.showId}`;

// Every row is one fixed height (the poster's; titles are a single truncated line), so a show's name and
// poster arriving later moves nothing.
function Entry({ entry, shows }: { entry: HistoryEntry; shows: ShowNames | null }) {
  const isTitle = entry.kind === "title";
  const show = isTitle || !shows ? undefined : shows.get(entry.showId);
  const src = posterUrl(isTitle ? entry.posterPath : (show?.posterPath ?? null), "w92");
  return (
    <li data-history-entry={entryKey(entry)} className="flex items-center gap-4 rounded-[14px] bg-[#27272a]/40 p-3">
      <div className="relative h-[69px] w-[46px] shrink-0 overflow-hidden rounded-[8px] bg-[#27272a]">
        {src && <Image fill sizes="46px" alt="" className="object-cover" src={src} />}
      </div>
      {isTitle ? (
        <div className="flex min-w-0 flex-1 flex-col items-start">
          <Link href={entryHref(entry)} className="max-w-full truncate font-medium text-white underline-offset-4 hover:underline">
            {entry.title}
          </Link>
          <span className="text-xs text-white/60">{entry.mediaType === "movie" ? "Movie" : "Series"}</span>
        </div>
      ) : (
        // The episode label is part of the link's name, so two rows of one show are told apart.
        <Link href={entryHref(entry)} className="group flex min-w-0 flex-1 flex-col items-start">
          {shows ? (
            <span className="max-w-full truncate font-medium text-white underline-offset-4 group-hover:underline">
              {show ? show.title : show === null ? UNKNOWN_SERIES : UNNAMED_SERIES}
            </span>
          ) : (
            <span aria-hidden className="my-1 h-4 w-40 max-w-full animate-pulse rounded bg-[#27272a]" />
          )}
          {/* A real space between the two lines keeps the name "Show S2 E3"; a flex container does not render it. */}
          {" "}
          <span className="text-xs text-white/60">{episodesLabel(entry)}</span>
        </Link>
      )}
    </li>
  );
}

/** The page's day groups. `shows` is null while the names of the episode rows are still loading. */
export function HistoryDays({ days, shows }: { days: HistoryDay[]; shows: ShowNames | null }) {
  const locale = useLocale();
  return (
    <>
      {days.map(({ day, entries, more }) => (
        <section key={day} data-history-day={day} aria-labelledby={`history-${day}`} className="flex flex-col gap-3">
          <h2 id={`history-${day}`} className="text-md font-semibold text-white md:text-xl lg:text-2xl">
            {historyDayLabel(day, locale)}
          </h2>
          <ul className="flex flex-col gap-3">
            {entries.map((entry) => (
              <Entry key={entryKey(entry)} entry={entry} shows={shows} />
            ))}
          </ul>
          {more > 0 && <p className="text-sm text-muted">{moreLabel(more)}</p>}
        </section>
      ))}
    </>
  );
}

/**
 * The same day groups with the episode rows named: EpisodeWatch stores no title or poster, so each of
 * `showIds` (already capped by the view) costs one cached TMDB lookup. A failed one is "Unknown series".
 */
export default async function NamedHistoryDays({ days, showIds }: { days: HistoryDay[]; showIds: number[] }) {
  const found = await mapSettled(showIds, getTvShowDetails, (id) => `history tv:${id}`);
  const shows: ShowNames = new Map(showIds.map((id) => [id, null]));
  for (const { item, value } of found) shows.set(item, { title: value.title, posterPath: value.posterPath });
  return <HistoryDays days={days} shows={shows} />;
}
