import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { buildMetadata, SITE_NAME } from "@/lib/metadata";
import { parseId } from "@/lib/params";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import { parseDiscoverQuery } from "@/lib/discoverQuery";
import { getTvGenres } from "@/lib/tmdb/genres";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const [t, locale] = await Promise.all([getTranslations("media.genre.series"), getLocale()]);
  const genreId = parseId(id);
  if (genreId === null) return buildMetadata({ title: t("metaFallback"), locale });

  const genres = await getTvGenres().catch(() => []);
  const genre = genres.find((g) => g.id === genreId);
  if (!genre) return buildMetadata({ title: t("metaFallback"), locale });

  return buildMetadata({
    title: t("heading", { genre: genre.name }),
    // English reads the genre mid-sentence in lower case; Arabic has no case, and a name TMDB left
    // untranslated keeps its capitals there.
    description: t("metaDescription", {
      genre: locale === "en" ? genre.name.toLowerCase() : genre.name,
      site: SITE_NAME,
    }),
    path: paths.seriesGenre(genreId),
    locale,
  });
}

export default async function SeriesGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = parseDiscoverQuery(await searchParams, "tv");

  const genreId = parseId(id);
  if (genreId === null) notFound();

  return <GenreGridView mediaType="tv" genreId={genreId} query={query} />;
}
