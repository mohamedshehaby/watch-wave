import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import SeriesDetailsView from "@/features/series/SeriesDetailsView";
import { paths } from "@/app/paths";
import { buildMetadata } from "@/lib/metadata";
import { getTvShowDetails } from "@/lib/tmdb/series";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const [t, locale] = await Promise.all([getTranslations("series.meta"), getLocale()]);
  const show = await getTvShowDetails(id).catch(() => null);
  if (!show) return buildMetadata({ title: t("seriesFallback"), locale });
  return buildMetadata({
    title: show.title,
    description: show.overview,
    image: show.backdropPath,
    path: paths.seriesDetails(show.id),
    locale,
  });
}

export default async function SeriesDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SeriesDetailsView id={id} />;
}
