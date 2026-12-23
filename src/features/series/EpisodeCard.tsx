import { useLocale, useTranslations } from "next-intl";
import React from "react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { FaStar } from "react-icons/fa6";
import { paths } from "@/app/paths";
import { stillUrl } from "@/lib/tmdb/images";
import { formatDate } from "@/lib/utils";
import EpisodeSpoilerGate from "./EpisodeSpoilerGate";
import EpisodeWatchToggle from "./EpisodeWatchToggle";
import type { Episode } from "@/lib/types";

function EpisodeCard({
  seriesId,
  episode,
}: {
  seriesId: string | number;
  episode: Episode;
}) {
  const src = stillUrl(episode.stillPath, "w300");
  const t = useTranslations("series.season");
  const locale = useLocale();
  const airDate = formatDate(episode.airDate, locale);

  return (
    <div className="group/ep relative">
      {/* Renders nothing unless the viewer hides spoilers and has not watched this episode. */}
      {(src || episode.overview) && (
        <EpisodeSpoilerGate
          showId={Number(seriesId)}
          seasonNumber={episode.seasonNumber}
          episodeNumber={episode.episodeNumber}
          variant="card"
        />
      )}
      <Link
        href={paths.episode(seriesId, episode.seasonNumber, episode.episodeNumber)}
        // Not prefetched, like MediaCard's link: a season page would build every episode page in view.
        prefetch={false}
        className="group flex flex-col gap-4 rounded-[14px] bg-surface-secondary/40 p-3 text-foreground transition hover:bg-surface-secondary sm:flex-row"
      >
        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-[10px] bg-surface-secondary sm:w-[220px]">
          {src ? (
            <Image
              fill
              sizes="(min-width: 640px) 220px, 100vw"
              alt={episode.name}
              className="object-cover brightness-90 transition group-hover:brightness-100"
              src={src}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-3xl font-semibold text-ink-a30">
              {episode.episodeNumber}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          {/* Clears the corner watch checkbox (sm up) only when it renders, so signed-out layout is untouched. */}
          <div className="flex items-baseline gap-3 sm:group-has-[input]/ep:pe-8">
            <span className="text-lg font-semibold text-ink-a40">{episode.episodeNumber}</span>
            <h3 dir="auto" className="truncate text-lg font-medium text-ink/90">{episode.name}</h3>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink/60 in-[.light]:text-ink/70">
            {airDate && <span>{airDate}</span>}
            {episode.runtime ? <span>{t("runtime", { minutes: episode.runtime })}</span> : null}
            {episode.rating > 0 && (
              <span className="flex items-center gap-1">
                <FaStar className="text-star" size="14" />
                {episode.rating.toFixed(1)}
              </span>
            )}
          </div>

          {episode.overview && (
            <p dir="auto" className="line-clamp-3 text-sm leading-relaxed text-ink/70">
              {episode.overview}
            </p>
          )}
        </div>
      </Link>
      <div className="absolute end-3 top-3 z-10">
        <EpisodeWatchToggle
          showId={Number(seriesId)}
          seasonNumber={episode.seasonNumber}
          episodeNumber={episode.episodeNumber}
          variant="card"
        />
      </div>
    </div>
  );
}

export default EpisodeCard;
