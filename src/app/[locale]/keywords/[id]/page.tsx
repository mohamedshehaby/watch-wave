import type { Metadata } from "next";
import { notFound } from "next/navigation";
import KeywordView from "@/features/media/KeywordView";
import { buildMetadata, SITE_NAME } from "@/lib/metadata";
import { parseId, parsePage } from "@/lib/params";
import { getKeyword } from "@/lib/tmdb/keywords";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string }>;
}): Promise<Metadata> {
  const [{ id }, { type }] = await Promise.all([params, searchParams]);
  const [t, locale] = await Promise.all([getTranslations("media.keyword"), getLocale()]);
  const keywordId = parseId(id);
  if (keywordId === null) return buildMetadata({ title: t("metaFallback"), locale });

  // Never throw from metadata: an unknown keyword still lets the page body
  // call notFound().
  const keyword = await getKeyword(keywordId).catch(() => null);
  if (!keyword) return buildMetadata({ title: t("metaFallback"), locale });

  return buildMetadata({
    title: t("metaTitle", { keyword: keyword.name }),
    description: t("metaDescription", { keyword: keyword.name, site: SITE_NAME }),
    // The series listing is its own page (paths.keyword leaves out the default, movie). Never the page number.
    path: paths.keyword(keywordId, { type: type === "tv" ? "tv" : "movie" }),
    locale,
  });
}

export default async function KeywordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string; page?: string }>;
}) {
  const { id } = await params;
  const { type, page } = await searchParams;

  const keywordId = parseId(id);
  if (keywordId === null) notFound();

  // Per spec §3.3 the type defaults to "movie"; an unknown value falls back to it
  // rather than 404ing, matching the trending page's rule for unknown params.
  return (
    <KeywordView
      keywordId={keywordId}
      mediaType={type === "tv" ? "tv" : "movie"}
      page={parsePage(page)}
    />
  );
}
