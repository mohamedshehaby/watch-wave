import React from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FaStar } from "react-icons/fa6";
import Container from "@/components/Container";
import Breadcrumbs from "@/features/common/Breadcrumbs";
import CastRow from "@/features/people/CastRow";
import { paths } from "@/app/paths";
import { TmdbError } from "@/lib/tmdb/client";
import { stillUrl } from "@/lib/tmdb/images";
import { getEpisodeDetails, getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";
import { formatDate } from "@/lib/utils";

async function EpisodeView({
  seriesId,
  seasonNumber,
  episodeNumber,
}: {
  seriesId: string;
  seasonNumber: string;
  episodeNumber: string;
}) {
  // Validate the raw strings first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and render the wrong episode.
  if (!/^\d+$/.test(seasonNumber) || !/^\d+$/.test(episodeNumber)) notFound();
  const season = Number(seasonNumber);
  const number = Number(episodeNumber);
  if (number < 1) notFound();

  const [show, seasonDetails, episode] = await Promise.all([
    getTvShowDetails(seriesId),
    getSeasonDetails(seriesId, season),
    getEpisodeDetails(seriesId, season, number),
  ]).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const src = stillUrl(episode.stillPath, "original");
  const airDate = formatDate(episode.airDate);
  const last = seasonDetails.episodes.length;
  const previous = number > 1 ? number - 1 : null;
  const next = number < last ? number + 1 : null;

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
        {src && (
          <div className="relative aspect-video w-full overflow-hidden rounded-[14px] bg-[#27272a] shadow-nextui-md">
            <Image fill sizes="100vw" priority alt={episode.name} className="object-cover" src={src} />
          </div>
        )}

        <div className="flex flex-col gap-4">
          <span className="text-sm text-white/50">
            {seasonDetails.name} &middot; Episode {episode.episodeNumber}
          </span>
          <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">
            {episode.name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-white/60">
            {airDate && <span>{airDate}</span>}
            {episode.runtime ? <span>{episode.runtime} min</span> : null}
            {episode.rating > 0 && (
              <span className="flex items-center gap-1">
                <FaStar className="text-yellow-500" size="14" />
                {episode.rating.toFixed(1)}
              </span>
            )}
          </div>

          {episode.overview && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-white/80 lg:text-base">
              {episode.overview}
            </p>
          )}
        </div>
      </section>

      <CastRow cast={episode.guestStars} title="Guest Stars" />

      <nav className="flex items-center justify-between gap-4 border-t border-white/10 pt-6">
        {previous ? (
          <Link
            href={paths.episode(seriesId, season, previous)}
            className="text-sm text-white/70 underline-offset-4 transition-colors hover:text-white hover:underline"
          >
            &larr; Episode {previous}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link
            href={paths.episode(seriesId, season, next)}
            className="text-sm text-white/70 underline-offset-4 transition-colors hover:text-white hover:underline"
          >
            Episode {next} &rarr;
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </Container>
  );
}

export default EpisodeView;
