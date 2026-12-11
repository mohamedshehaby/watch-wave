"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { Tabs } from "@heroui/react";
import { paths } from "@/app/paths";
import type { WatchlistTab } from "@/lib/types";
import { WATCHLIST_TABS } from "./watchlistTabs";

/** URL-driven: no state; a selection pushes a new URL (dropping `page`). */
function WatchlistTabBar({
  tab,
  counts,
}: {
  tab: WatchlistTab;
  counts: Partial<Record<WatchlistTab, number>>;
}) {
  const router = useRouter();

  return (
    <Tabs
      selectedKey={tab}
      onSelectionChange={(key) => router.push(paths.watchlist(key as WatchlistTab))}
    >
      <Tabs.ListContainer>
        <Tabs.List aria-label="Library lists">
          {WATCHLIST_TABS.map((t) => (
            <Tabs.Tab key={t.id} id={t.id}>
              {t.label}
              {counts[t.id] !== undefined && (
                <>
                  {" "}
                  <span className="text-white/60">{counts[t.id]}</span>
                </>
              )}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
    </Tabs>
  );
}

export default WatchlistTabBar;
