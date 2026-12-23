import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  entryHref,
  episodesLabel,
  historyDayLabel,
  type HistoryDay,
  type HistoryEntry,
} from "@/lib/history";
import { mapSettled } from "@/lib/tmdb/details";
import { posterUrl } from "@/lib/tmdb/images";
import { getTvShowDetails } from "@/lib/tmdb/series";

type Show = { title: string; posterPath: string | null };
/** Looked-up shows by id; `null` = the lookup failed, absent = past the cap. */
export type ShowNames = Map<number, Show | null>;

const entryKey = (entry: HistoryEntry) =>
  entry.kind === "title" ? `${entry.mediaType}:${entry.tmdbId}` : `episodes:${entry.showId}`;

// Every row is one fixed height (the poster's; titles are a single truncated line), so a show's name and
// poster arriving later moves nothing.
function Entry({ entry, shows }: { entry: HistoryEntry; shows: ShowNames | null }) {
  const t = useTranslations("stats.history");
  // Season and episode numbers go in as text: a season numbered by its year must not become "2,024".
  const episodes = () => {
    if (entry.kind === "title") return "";
    const label = episodesLabel(entry);
    if (label.kind === "episode") return t("episode", { season: String(label.season), episode: String(label.episode) });
    if (label.kind === "run") {
      return t("episodeRun", { season: String(label.season), first: String(label.first), last: String(label.last) });
    }
    return t("episodeCount", { count: label.episodes, formatted: String(label.episodes) });
  };
  const isTitle = entry.kind === "title";
  const show = isTitle || !shows ? undefined : shows.get(entry.showId);
  const src = posterUrl(isTitle ? entry.posterPath : (show?.posterPath ?? null), "w92");
  return (
    <li data-history-entry={entryKey(entry)} className="flex items-center gap-4 rounded-[14px] bg-surface-secondary/40 p-3">
      <div className="relative h-[69px] w-[46px] shrink-0 overflow-hidden rounded-[8px] bg-surface-secondary">
        {src && <Image fill sizes="46px" alt="" className="object-cover" src={src} />}
      </div>
      {isTitle ? (
        <div className="flex min-w-0 flex-1 flex-col items-start">
          {/* The stored title can be in the other language (saved from the other site): it sets its own direction. */}
          <Link prefetch={false}
            href={entryHref(entry)}
            dir="auto"
            className="max-w-full truncate font-medium text-ink underline-offset-4 hover:underline"
          >
            {entry.title}
          </Link>
          <span className="text-xs text-ink/60">{entry.mediaType === "movie" ? t("movie") : t("series")}</span>
        </div>
      ) : (
        // The episode label is part of the link's name, so two rows of one show are told apart.
        <Link prefetch={false} href={entryHref(entry)} className="group flex min-w-0 flex-1 flex-col items-start">
          {shows ? (
            <span dir="auto" className="max-w-full truncate font-medium text-ink underline-offset-4 group-hover:underline">
              {/* null: the lookup failed. Absent: past the page's lookup cap, its name was never asked for. */}
              {show ? show.title : show === null ? t("unknownSeries") : t("unnamedSeries")}
            </span>
          ) : (
            <span aria-hidden className="my-1 h-4 w-40 max-w-full animate-pulse rounded bg-surface-secondary" />
          )}
          {/* A real space between the two lines keeps the name "Show S2 E3"; a flex container does not render it. */}
          {" "}
          <span className="text-xs text-ink/60">{episodes()}</span>
        </Link>
      )}
    </li>
  );
}

/** The page's day groups. `shows` is null while the names of the episode rows are still loading. */
export function HistoryDays({ days, shows }: { days: HistoryDay[]; shows: ShowNames | null }) {
  const locale = useLocale();
  const t = useTranslations("stats.history");
  return (
    <>
      {days.map(({ day, entries, more }) => (
        <section key={day} data-history-day={day} aria-labelledby={`history-${day}`} className="flex flex-col gap-3">
          <h2 id={`history-${day}`} className="text-md font-semibold text-ink md:text-xl lg:text-2xl">
            {historyDayLabel(day, locale)}
          </h2>
          <ul className="flex flex-col gap-3">
            {entries.map((entry) => (
              <Entry key={entryKey(entry)} entry={entry} shows={shows} />
            ))}
          </ul>
          {more > 0 && <p className="text-sm text-muted">{t("more", { count: more, formatted: String(more) })}</p>}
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
