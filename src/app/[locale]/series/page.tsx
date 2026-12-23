import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { buildMetadata } from "@/lib/metadata";
import { getTvShows, isTvListKind } from "@/lib/tmdb/series";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import { parsePage } from "@/lib/params";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ list?: string }>;
}): Promise<Metadata> {
  const { list } = await searchParams;
  const [t, locale] = await Promise.all([getTranslations("shared.listPages.series"), getLocale()]);
  if (!list || !isTvListKind(list)) return buildMetadata({ title: t("fallback"), locale });
  return buildMetadata({ title: t(list), path: paths.series(list), locale });
}

async function SeriesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; list?: string }>;
}) {
  const { page: pageParam, list } = await searchParams;
  const page = parsePage(pageParam);

  if (!list || !isTvListKind(list)) notFound();
  const t = await getTranslations("common.nav.lists");

  return (
    <Container className="flex flex-col gap-12">
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={t(list)}
          headingLevel="h1"
          fetchItems={() => getTvShows(list, page)}
          displayCount={21}
          showPagination={true}
        />
      </Suspense>
    </Container>
  );
}

export default SeriesPage;
