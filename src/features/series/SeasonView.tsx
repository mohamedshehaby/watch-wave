import { getLocale, getTranslations } from "next-intl/server";
import React from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import Breadcrumbs from "@/features/common/Breadcrumbs";
import { SeasonJsonLd } from "@/features/common/JsonLd";
import EpisodeList from "@/features/series/EpisodeList";
import SeasonProgress from "@/features/series/SeasonProgress";
import { paths } from "@/app/paths";
import { TmdbError } from "@/lib/tmdb/client";
import { posterUrl } from "@/lib/tmdb/images";
import { getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";
import { parseId } from "@/lib/params";
import { formatDate } from "@/lib/utils";

async function SeasonView({
  seriesId,
  seasonNumber,
}: {
  seriesId: string;
  seasonNumber: string;
}) {
  const parsed = parseId(seasonNumber);
  if (parsed === null) notFound();

  const [show, season] = await Promise.all([
    getTvShowDetails(seriesId),
    getSeasonDetails(seriesId, parsed, true),
  ]).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const src = posterUrl(season.posterPath, "w342");
  const [t, locale] = await Promise.all([getTranslations("series.season"), getLocale()]);
  const airDate = formatDate(season.airDate, locale);

  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <Breadcrumbs
        items={[
          { label: show.title, href: paths.seriesDetails(seriesId) },
          { label: season.name },
        ]}
      />

      <section className="flex flex-col gap-8 md:flex-row">
        <div className="relative aspect-[2/3] w-[200px] shrink-0 overflow-hidden rounded-[14px] bg-surface-secondary shadow-nextui-md md:w-[280px]">
          {src ? (
            <Image
              fill
              sizes="(min-width: 768px) 280px, 200px"
              priority
              alt={season.name}
              className="object-cover"
              src={src}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center px-4 text-center text-xl font-semibold text-ink-a50">
              {season.name}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">
            <bdi>{season.name}</bdi>
          </h1>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink/60">
            <span>{show.title}</span>
            {airDate && <span>{airDate}</span>}
            <span>{t("episodeCount", { count: season.episodeCount })}</span>
          </div>
          {season.overview && (
            <p dir="auto" className="whitespace-pre-line text-sm leading-relaxed text-ink/80 lg:text-base">
              {season.overview}
            </p>
          )}
          <SeasonProgress
            showId={show.id}
            seasonNumber={parsed}
            seasonAirDate={season.airDate}
            episodes={season.episodes.map(({ episodeNumber, airDate }) => ({ episodeNumber, airDate }))}
          />
        </div>
      </section>

      <EpisodeList seriesId={seriesId} episodes={season.episodes} />
      <SeasonJsonLd show={show} season={season} />
    </Container>
  );
}

export default SeasonView;
