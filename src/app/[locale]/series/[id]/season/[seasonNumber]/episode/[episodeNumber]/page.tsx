import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import EpisodeView from "@/features/series/EpisodeView";
import { buildMetadata } from "@/lib/metadata";
import { parseId } from "@/lib/params";
import { getEpisodeDetails, getSeasonDetails, withSeasonText } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";

// Cached for everyone and rebuilt at most once a day (TMDB's data is cached that long too): no path is built
// ahead of time, each is rendered on its first visit and then served from the cache. Nothing rendered here
// may read the session, cookies, headers or `searchParams`: that would silently make the route dynamic again.
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string; episodeNumber: string }>;
}): Promise<Metadata> {
  const { id, seasonNumber, episodeNumber } = await params;
  const [t, locale] = await Promise.all([getTranslations("series.meta"), getLocale()]);
  const season = parseId(seasonNumber);
  const number = parseId(episodeNumber);
  if (season === null || number === null) return buildMetadata({ title: t("episodeFallback"), locale });

  // The same three requests the page body makes (deduplicated), so the fallback text costs nothing more.
  const [show, details, seasonDetails] = await Promise.all([
    getTvShowDetails(id).catch(() => null),
    getEpisodeDetails(id, season, number).catch(() => null),
    getSeasonDetails(id, season, true).catch(() => null),
  ]);
  if (!show || !details) return buildMetadata({ title: t("episodeFallback"), locale });
  const episode = seasonDetails ? withSeasonText(details, seasonDetails) : details;

  return buildMetadata({
    title: t("episodeTitle", { show: show.title, season, episode: number, name: episode.name }),
    description: episode.overview || show.overview,
    image: show.backdropPath,
    path: paths.episode(show.id, season, number),
    locale,
  });
}

export default async function EpisodePage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string; episodeNumber: string }>;
}) {
  const { id, seasonNumber, episodeNumber } = await params;
  return (
    <EpisodeView seriesId={id} seasonNumber={seasonNumber} episodeNumber={episodeNumber} />
  );
}
