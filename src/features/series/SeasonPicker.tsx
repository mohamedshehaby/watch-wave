import React from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import { posterUrl } from "@/lib/tmdb/images";
import type { Season } from "@/lib/types";

function SeasonPicker({
  seriesId,
  seasons,
}: {
  seriesId: string | number;
  seasons: Season[];
}) {
  // Season 0 holds Specials; the spec keeps it out of the picker.
  // A season with no episodes yet (e.g. an announced-but-unaired season) would
  // link to a page with nothing to show, so it is filtered out too.
  const t = useTranslations("series.season");
  const listed = seasons
    .filter((s) => s.seasonNumber > 0 && s.episodeCount > 0)
    .sort((a, b) => a.seasonNumber - b.seasonNumber);

  if (listed.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{t("heading")}</Heading>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 scrollbar-none">
        {listed.map((season) => {
          const src = posterUrl(season.posterPath, "w342");
          const year = season.airDate ? season.airDate.slice(0, 4) : null;

          return (
            <li key={season.id} className="shrink-0">
              <Link prefetch={false}
                href={paths.season(seriesId, season.seasonNumber)}
                className="group flex w-[160px] shrink-0 flex-col gap-2 text-foreground"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[14px] bg-surface-secondary shadow-nextui-md">
                  {src ? (
                    <Image
                      fill
                      sizes="160px"
                      alt={season.name}
                      className="object-cover brightness-90 transition group-hover:scale-105 group-hover:brightness-100"
                      src={src}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center px-2 text-center text-sm font-semibold text-ink-a50">
                      {season.name}
                    </span>
                  )}
                </div>
                <div className="flex flex-col">
                  <bdi className="truncate text-sm font-medium text-ink/90">
                    {season.name}
                  </bdi>
                  <span className="truncate text-xs text-ink/60">
                    {t("episodeCount", { count: season.episodeCount })}
                  </span>
                  {year && <span className="truncate text-xs text-ink-a40">{year}</span>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default SeasonPicker;
