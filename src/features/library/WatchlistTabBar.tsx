"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { Tabs } from "@heroui/react";
import TabsListContainer from "@/components/TabsListContainer";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("library.client.tabs");

  return (
    <Tabs
      selectedKey={tab}
      onSelectionChange={(key) => router.push(paths.watchlist(key as WatchlistTab))}
    >
      <TabsListContainer>
        <Tabs.List aria-label={t("label")}>
          {WATCHLIST_TABS.map((item) => (
            <Tabs.Tab key={item.id} id={item.id}>
              {t(item.label)}
              {counts[item.id] !== undefined && (
                <>
                  {" "}
                  <span className="text-ink/60 in-[.light]:text-ink/70">{counts[item.id]}</span>
                </>
              )}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </TabsListContainer>
    </Tabs>
  );
}

export default WatchlistTabBar;
