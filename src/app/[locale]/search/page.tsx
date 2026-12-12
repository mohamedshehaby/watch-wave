import type { Metadata } from "next";
import Container from "@/components/Container";
import SearchView from "@/features/search/SearchView";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";

export const dynamic = "force-dynamic";

/** A repeated param (`?q=a&q=b`) arrives as an array; use the first value. */
function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}): Promise<Metadata> {
  const { q } = await searchParams;
  const query = (firstParam(q) ?? "").trim();
  const [t, locale] = await Promise.all([getTranslations("search.meta"), getLocale()]);
  return buildMetadata({
    title: query ? t("results", { query }) : t("title"),
    // Results are not indexed per query: every search URL names the bare page, the one the sitemap lists,
    // as its canonical.
    path: paths.search(),
    locale,
  });
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[]; tab?: string | string[] }>;
}) {
  const { q, page: pageParam, tab: tabParam } = await searchParams;
  const query = (firstParam(q) ?? "").trim();
  const page = parsePage(firstParam(pageParam));
  const tab = firstParam(tabParam);
  const t = await getTranslations("search.page");

  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">
        {query ? t.rich("results", { query, q: (chunks) => <bdi>{chunks}</bdi> }) : t("title")}
      </h1>
      <SearchView query={query} page={page} tab={tab} />
    </Container>
  );
}
