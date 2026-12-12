import React from "react";
import SearchResults from "@/features/search/SearchResults";
import SearchTabs from "@/features/search/SearchTabs";
import { countByKind, firstNonEmptyKind, searchMulti } from "@/lib/tmdb/search";
import type { SearchHit } from "@/lib/types";
import { getTranslations } from "next-intl/server";

function isKind(value: string | undefined): value is SearchHit["kind"] {
  return value === "movie" || value === "tv" || value === "person";
}

async function SearchView({
  query,
  page,
  tab,
}: {
  query: string;
  page: number;
  tab?: string;
}) {
  if (!query) {
    const t = await getTranslations("search.page");
    return <p className="py-16 text-center text-white/60">{t("prompt")}</p>;
  }

  const { items, totalPages } = await searchMulti(query, page);
  const counts = countByKind(items);
  const activeTab = isKind(tab) ? tab : firstNonEmptyKind(counts);
  const hits = items.filter((hit) => hit.kind === activeTab);

  return (
    <div className="flex flex-col gap-8">
      <SearchTabs query={query} counts={counts} activeTab={activeTab} />
      <SearchResults query={query} hits={hits} totalPages={totalPages} />
    </div>
  );
}

export default SearchView;
