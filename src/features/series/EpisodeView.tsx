import { getLocale, getTranslations } from "next-intl/server";
import React, { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { notFound } from "next/navigation";
import { FaStar } from "react-icons/fa6";
import Container from "@/components/Container";
import HeroPicture from "@/components/HeroPicture";
import Breadcrumbs from "@/features/common/Breadcrumbs";
import CastRow from "@/features/people/CastRow";
import ImageGallery from "@/features/common/ImageGallery";
import { EpisodeJsonLd } from "@/features/common/JsonLd";
import EpisodeSpoilerGate from "@/features/series/EpisodeSpoilerGate";
import EpisodeWatchToggle from "@/features/series/EpisodeWatchToggle";
import { paths } from "@/app/paths";
import { TmdbError } from "@/lib/tmdb/client";
import { getEpisodeImages } from "@/lib/tmdb/gallery";
import { stillUrl } from "@/lib/tmdb/images";
import { getEpisodeDetails, getSeasonDetails, withSeasonText } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";
import { parseId } from "@/lib/params";
import { formatDate } from "@/lib/utils";
import type { Episode } from "@/lib/types";

/**
 * The still's two files, named as HeroPicture's props so the pair cannot be swapped where it is used.
 * Phones get 1280px, more pixels than their screen is wide; an original can be 3840 wide and over 2 MB.
 * Wider screens keep the original: the picture is up to 1264px wide there, 2528 real pixels at 2x.
 * Accepted: TMDB's image host upscales, so a still whose original is narrower than 1280px is a bigger
 * download on a phone than the original was (a 400x300 one about 5 times the bytes, 30 KB to 150 KB).
 * The episode as mapped carries no still width, so choosing per still would cost a field or a request.
 */
export function episodeStill(stillPath: string | null): { narrow: string; wide: string } | null {
  const narrow = stillUrl(stillPath, "w1280");
  const wide = stillUrl(stillPath, "original");
  return narrow && wide ? { narrow, wide } : null;
}

export interface EpisodeNeighbours {
  previous: number | null;
  next: number | null;
}

/**
 * Locates the previous/next episode by position in the season's own episode
 * list rather than by arithmetic on episode numbers: a season's episodes are
 * not always a contiguous 1..length run (e.g. [1, 2, 4, 5], with specials or
 * gaps), so "number - 1" / "number + 1" can point at an episode that doesn't
 * exist. If the current episode isn't found in the list at all, no
 * neighbours are returned rather than guessed. Episodes numbered below 1 are
 * filtered out of the candidate list before the lookup, mirroring
 * EpisodeList's own rule, since those episodes are unroutable and would
 * otherwise surface a neighbour link that 404s.
 */
export function findEpisodeNeighbours(
  episodes: Pick<Episode, "episodeNumber">[],
  currentEpisodeNumber: number,
): EpisodeNeighbours {
  const navigable = episodes.filter((e) => e.episodeNumber >= 1);
  const index = navigable.findIndex((e) => e.episodeNumber === currentEpisodeNumber);
  if (index === -1) return { previous: null, next: null };

  return {
    previous: index > 0 ? navigable[index - 1].episodeNumber : null,
    next: index < navigable.length - 1 ? navigable[index + 1].episodeNumber : null,
  };
}

async function EpisodeStills({
  seriesId,
  seasonNumber,
  episodeNumber,
  title,
}: {
  seriesId: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
}) {
  const t = await getTranslations("series.episode");
  const stills = await getEpisodeImages(seriesId, seasonNumber, episodeNumber).catch((e: unknown) => {
    console.warn(`stills unavailable for ${seriesId} s${seasonNumber}e${episodeNumber}`, e);
    return [];
  });
  return <ImageGallery images={stills} title={title} heading={t("stills")} />;
}

async function EpisodeView({
  seriesId,
  seasonNumber,
  episodeNumber,
}: {
  seriesId: string;
  seasonNumber: string;
  episodeNumber: string;
}) {
  // parseId is strict: Number() accepts full JS numeric-literal syntax, so
  // "1e1" would otherwise pass as 10 and render the wrong episode.
  const season = parseId(seasonNumber);
  const number = parseId(episodeNumber);
  if (season === null || number === null || number < 1) notFound();

  const [show, seasonDetails, details] = await Promise.all([
    getTvShowDetails(seriesId),
    getSeasonDetails(seriesId, season, true),
    getEpisodeDetails(seriesId, season, number),
  ]).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  // The season is fetched anyway and carries the English fallback, so the episode's blank text costs no request.
  const episode = withSeasonText(details, seasonDetails);
  const still = episodeStill(episode.stillPath);
  const [t, tSeason, locale] = await Promise.all([
    getTranslations("series.episode"),
    getTranslations("series.season"),
    getLocale(),
  ]);
  const airDate = formatDate(episode.airDate, locale);
  const { previous, next } = findEpisodeNeighbours(seasonDetails.episodes, number);

  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <Breadcrumbs
        items={[
          { label: show.title, href: paths.seriesDetails(seriesId) },
          { label: seasonDetails.name, href: paths.season(seriesId, season) },
          { label: episode.name },
        ]}
      />

      <section className="flex flex-col gap-6">
        <div className="relative aspect-video w-full overflow-hidden rounded-[14px] bg-surface-secondary shadow-nextui-md">
          {still ? (
            <HeroPicture {...still} alt={episode.name} className="object-cover" priority />
          ) : (
            <span className="flex h-full w-full items-center justify-center px-4 text-center text-xl font-semibold text-ink-a50">
              {episode.name}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <span className="text-sm text-ink-a50">
            {t.rich("context", {
              season: seasonDetails.name,
              number: episode.episodeNumber,
              bdi: (chunks) => <bdi>{chunks}</bdi>,
            })}
          </span>
          <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">
            <bdi>{episode.name}</bdi>
          </h1>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink/60">
            {airDate && <span>{airDate}</span>}
            {episode.runtime ? <span>{tSeason("runtime", { minutes: episode.runtime })}</span> : null}
            {episode.rating > 0 && (
              <span className="flex items-center gap-1">
                <FaStar className="text-star" size="14" />
                {episode.rating.toFixed(1)}
              </span>
            )}
          </div>

          <EpisodeWatchToggle showId={show.id} seasonNumber={season} episodeNumber={number} variant="page" />

          {/* Renders nothing unless the viewer hides spoilers and has not watched this episode. */}
          {(still || episode.overview) && (
            <EpisodeSpoilerGate showId={show.id} seasonNumber={season} episodeNumber={number} variant="page" />
          )}

          {episode.overview && (
            <p dir="auto" className="whitespace-pre-line text-sm leading-relaxed text-ink/80 lg:text-base">
              {episode.overview}
            </p>
          )}
        </div>
      </section>

      <CastRow cast={episode.guestStars} title={t("guestStars")} />

      <Suspense fallback={null}>
        <EpisodeStills
          seriesId={seriesId}
          seasonNumber={season}
          episodeNumber={number}
          title={episode.name}
        />
      </Suspense>

      <nav
        aria-label={t("navigation")}
        className="flex items-center justify-between gap-4 border-t border-ink/10 pt-6"
      >
        {previous !== null ? (
          <Link
            href={paths.episode(seriesId, season, previous)}
            className="text-sm text-ink/70 underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            {t("previous", { number: previous })}
          </Link>
        ) : (
          <span />
        )}
        {next !== null ? (
          <Link
            href={paths.episode(seriesId, season, next)}
            className="text-sm text-ink/70 underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            {t("next", { number: next })}
          </Link>
        ) : (
          <span />
        )}
      </nav>
      <EpisodeJsonLd show={show} season={seasonDetails} episode={episode} />
    </Container>
  );
}

export default EpisodeView;
