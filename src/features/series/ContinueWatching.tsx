import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import { getLastWatchedPerShow } from "@/lib/actions/episodes";
import { posterUrl } from "@/lib/tmdb/images";
import { getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";
import { isNewEpisode } from "@/lib/upcoming";
import { todayIso } from "@/lib/utils";
import {
  nextEpisodeToWatch,
  nextSeasonWithEpisodes,
} from "@/features/series/nextEpisode";

const DISPLAY = 6;
// Extra candidates so finished or failing shows do not leave the row short.
const CANDIDATES = 12;

type Last = Awaited<ReturnType<typeof getLastWatchedPerShow>>[number];

async function resolveCard(last: Last, today: string) {
  const { showId } = last;
  const [show, season] = await Promise.all([
    getTvShowDetails(showId),
    getSeasonDetails(showId, last.seasonNumber),
  ]);
  let next = nextEpisodeToWatch(last, [season], today);
  if (!next) {
    const n = nextSeasonWithEpisodes(show.seasons, last.seasonNumber);
    if (n !== null) {
      next = nextEpisodeToWatch(last, [await getSeasonDetails(showId, n)], today);
    }
  }
  // The badge needs no extra request: the episode's date came with the season already fetched.
  return next && { show, next, isNew: isNewEpisode(next.airDate, last.watchedAt, today) };
}

async function loadCards() {
  try {
    const history = await getLastWatchedPerShow(CANDIDATES);
    const today = todayIso();
    const settled = await Promise.allSettled(history.map((h) => resolveCard(h, today)));
    return settled
      .flatMap((r) => {
        if (r.status === "rejected") {
          console.warn("continue watching: skipped a show", r.reason);
          return [];
        }
        return r.value ? [r.value] : [];
      })
      .slice(0, DISPLAY);
  } catch (e) {
    console.warn("continue watching unavailable for the home page", e);
    return [];
  }
}

/** Optional home row: any failure warns and renders nothing. */
async function ContinueWatching() {
  const cards = await loadCards();
  if (cards.length === 0) return null;
  const t = await getTranslations("series.continueWatching");

  return (
    <section data-continue-watching className="flex flex-col gap-4">
      <Heading as="h2">{t("heading")}</Heading>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 scrollbar-none">
        {cards.map(({ show, next, isNew }) => {
          const src = posterUrl(show.posterPath, "w342");
          return (
            <li key={show.id} className="shrink-0">
              <Link prefetch={false}
                href={paths.episode(show.id, next.seasonNumber, next.episodeNumber)}
                className="group relative flex w-[160px] shrink-0 flex-col gap-2 text-foreground"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[14px] bg-surface-secondary shadow-nextui-md">
                  {src ? (
                    <Image
                      fill
                      sizes="160px"
                      alt=""
                      className="object-cover brightness-90 transition group-hover:scale-105 group-hover:brightness-100"
                      src={src}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center px-2 text-center text-sm font-semibold text-ink-a50">
                      {show.title}
                    </span>
                  )}
                </div>
                <div className="flex flex-col">
                  <bdi className="truncate text-sm font-medium text-ink/90">{show.title}</bdi>
                  <span className="truncate text-xs text-ink/60">
                    {t("next", { season: next.seasonNumber, episode: next.episodeNumber })}
                  </span>
                </div>
                {/* Last in the link so "New episode" ends its accessible name; drawn on the poster's corner. */}
                {isNew && (
                  <span className="absolute start-2 top-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white shadow-md">
                    {t("newEpisode")}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default ContinueWatching;
