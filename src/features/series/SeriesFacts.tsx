import React from "react";
import NetworkRow from "@/features/series/NetworkRow";
import { formatDate } from "@/lib/utils";
import type { Network, TvShowDetails } from "@/lib/types";

// --- C: temporary until B merges ---
// Sub-project B maps TMDB's `networks` onto TvShowDetails (spec §3.2). Until B
// merges, this worktree's TvShowDetails has no such field, so it is read
// structurally here instead of as `show.networks`. ON MERGE: DELETE this helper
// and pass `show.networks` directly — the value and the type are identical.
function showNetworks(show: TvShowDetails): Network[] {
  return (show as TvShowDetails & { networks?: Network[] }).networks ?? [];
}
// --- end C temporary ---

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
  const firstAired = formatDate(show.releaseDate);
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
      <NetworkRow networks={showNetworks(show)} />
      {links}
    </section>
  );
}

export default SeriesFacts;
