import type { Metadata } from "next";
import Container from "@/components/Container";
import SearchView from "@/features/search/SearchView";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}): Promise<Metadata> {
  const { q } = await searchParams;
  const query = (q ?? "").trim();
  return buildMetadata({
    title: query ? `Search results for “${query}”` : "Search",
  });
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; tab?: string }>;
}) {
  const { q, page: pageParam, tab } = await searchParams;
  const query = (q ?? "").trim();
  const page = parsePage(pageParam);

  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">
        {query ? `Search results for “${query}”` : "Search"}
      </h1>
      <SearchView query={query} page={page} tab={tab} />
    </Container>
  );
}
