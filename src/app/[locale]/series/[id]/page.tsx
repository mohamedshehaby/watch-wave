import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import SeriesDetailsView from "@/features/series/SeriesDetailsView";
import { paths } from "@/app/paths";
import { buildMetadata } from "@/lib/metadata";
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
