import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import SeasonView from "@/features/series/SeasonView";
import { buildMetadata } from "@/lib/metadata";
import { parseId } from "@/lib/params";
import { getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string }>;
}): Promise<Metadata> {
  const { id, seasonNumber } = await params;
  const [t, locale] = await Promise.all([getTranslations("series.meta"), getLocale()]);
  const parsed = parseId(seasonNumber);
  if (parsed === null) return buildMetadata({ title: t("seasonFallback"), locale });

  const [show, season] = await Promise.all([
    getTvShowDetails(id).catch(() => null),
    getSeasonDetails(id, parsed, true).catch(() => null),
  ]);
  if (!show || !season) return buildMetadata({ title: t("seasonFallback"), locale });

  return buildMetadata({
    title: t("seasonTitle", { show: show.title, season: season.name }),
    description: season.overview || show.overview,
    image: show.backdropPath,
    path: paths.season(show.id, parsed),
    locale,
  });
}

export default async function SeasonPage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string }>;
}) {
  const { id, seasonNumber } = await params;
  return <SeasonView seriesId={id} seasonNumber={seasonNumber} />;
}
