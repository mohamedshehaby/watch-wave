import { useLocale } from "next-intl";
import React from "react";
import NetworkRow from "@/features/series/NetworkRow";
import { formatDate } from "@/lib/utils";
import type { TvShowDetails } from "@/lib/types";

function SeriesFacts({
  show,
  certification,
  links,
}: {
  show: TvShowDetails;
  /** Filled by SeriesDetailsView with a <Suspense>-wrapped <CertificationBadge>. */
  certification?: React.ReactNode;
  /** Filled by SeriesDetailsView with a <Suspense>-wrapped <ExternalLinks>. */
  links?: React.ReactNode;
}) {
  const locale = useLocale();
  const firstAired = formatDate(show.releaseDate, locale);
  const seasonsLabel = show.numberOfSeasons === 1 ? "1 season" : `${show.numberOfSeasons} seasons`;
  const episodesLabel = show.numberOfEpisodes === 1 ? "1 episode" : `${show.numberOfEpisodes} episodes`;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
        <span>{seasonsLabel} &middot; {episodesLabel}</span>
        {firstAired && <span>First aired {firstAired}</span>}
        {certification}
      </div>
      {show.tagline && <p className="italic text-white/50">{show.tagline}</p>}
      <NetworkRow networks={show.networks} />
      {links}
    </section>
  );
}

export default SeriesFacts;
