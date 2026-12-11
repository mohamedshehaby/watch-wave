"use client";
import React from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { Tabs } from "@heroui/react";
import { KIND_ORDER, type HitCounts, type SearchHit } from "@/lib/types";

const TAB_LABEL: Record<SearchHit["kind"], string> = {
  movie: "Movies",
  tv: "Series",
  person: "People",
};

/**
 * TMDB's /search/multi paginates across all three kinds together, so a count
 * here can only ever describe the page currently loaded, never the whole
 * result set. Every label says "on this page" so nobody reads it as a total.
 */
function SearchTabs({
  query,
  counts,
  activeTab,
}: {
  query: string;
  counts: HitCounts;
  activeTab: SearchHit["kind"];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const selectTab = (kind: SearchHit["kind"]) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("q", query);
    params.set("tab", kind);
    params.delete("page");
    router.replace(`/search?${params.toString()}`);
  };

  return (
    <Tabs selectedKey={activeTab} onSelectionChange={(key) => selectTab(key as SearchHit["kind"])}>
      <Tabs.ListContainer>
        <Tabs.List aria-label="Search result type">
          {KIND_ORDER.map((kind) => (
            <Tabs.Tab key={kind} id={kind}>
              {`${TAB_LABEL[kind]} (${counts[kind]} on this page)`}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
    </Tabs>
  );
}

export default SearchTabs;
