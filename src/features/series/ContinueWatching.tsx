import Image from "next/image";
import Link from "next/link";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import { getLastWatchedPerShow } from "@/lib/actions/episodes";
import { posterUrl } from "@/lib/tmdb/images";
import { getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";
import {
  nextEpisodeToWatch,
  nextSeasonWithEpisodes,
  todayIso,
  type EpisodeRef,
} from "@/features/series/nextEpisode";

const DISPLAY = 6;
// Extra candidates so finished or failing shows do not leave the row short.
const CANDIDATES = 12;

type Last = Awaited<ReturnType<typeof getLastWatchedPerShow>>[number];

// TMDB can send an empty air date, which isAired would treat as aired.
const seasonOf = (s: Awaited<ReturnType<typeof getSeasonDetails>>) => ({
  seasonNumber: s.seasonNumber,
  episodes: s.episodes.map((e) => ({ ...e, airDate: e.airDate || null })),
});

async function resolveCard(last: Last, today: string) {
  const { showId } = last;
  const [show, season] = await Promise.all([
    getTvShowDetails(showId),
    getSeasonDetails(showId, last.seasonNumber),
  ]);
  let next: EpisodeRef | null = nextEpisodeToWatch(last, [seasonOf(season)], today);
  if (!next) {
    const n = nextSeasonWithEpisodes(show.seasons, last.seasonNumber);
    if (n !== null) {
      next = nextEpisodeToWatch(last, [seasonOf(await getSeasonDetails(showId, n))], today);
    }
  }
  return next && { show, next };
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

  return (
    <section data-continue-watching className="flex flex-col gap-4">
      <Heading as="h2">Continue Watching</Heading>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 scrollbar-none">
        {cards.map(({ show, next }) => {
          const src = posterUrl(show.posterPath, "w342");
          return (
            <li key={show.id} className="shrink-0">
              <Link
                href={paths.episode(show.id, next.seasonNumber, next.episodeNumber)}
                className="group flex w-[160px] shrink-0 flex-col gap-2 text-foreground"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[14px] bg-[#27272a] shadow-nextui-md">
                  {src ? (
                    <Image
                      fill
                      sizes="160px"
                      alt={show.title}
                      className="object-cover brightness-90 transition group-hover:scale-105 group-hover:brightness-100"
                      src={src}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center px-2 text-center text-sm font-semibold text-white/50">
                      {show.title}
                    </span>
                  )}
                </div>
                <div className="flex flex-col">
                  <span className="truncate text-sm font-medium text-white/90">{show.title}</span>
                  <span className="truncate text-xs text-white/60">
                    {`S${next.seasonNumber} · E${next.episodeNumber}`}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default ContinueWatching;
