import React from "react";
import { redirect } from "next/navigation";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getWatchStatusCounts, getWatchStatusPage } from "@/lib/actions/watchStatus";
import { getRatingMap, getRatingsPage } from "@/lib/actions/ratings";
import RatedGrid from "@/features/ratings/RatedGrid";
import type { WatchlistTab } from "@/lib/types";
import WatchStatusGrid from "./WatchStatusGrid";
import WatchlistTabBar from "./WatchlistTabBar";
import { WATCHLIST_TABS } from "./watchlistTabs";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Watchlist</h1>
      {children}
    </Container>
  );
}

async function WatchlistView({ tab, page }: { tab: WatchlistTab; page: number }) {
  const user = await getCurrentUser();
  if (!user) redirect(paths.auth());

  if (tab === "rated") {
    const [counts, { items, total, pageSize }] = await Promise.all([getWatchStatusCounts(), getRatingsPage(page)]);
    if (items.length === 0 && total > 0) redirect(paths.watchlist(tab, Math.ceil(total / pageSize)));
    const pages = Math.ceil(total / pageSize);
    return (
      <Shell>
        <WatchlistTabBar tab={tab} counts={{ ...counts, rated: total }} />
        <RatedGrid rows={items} />
        {pages > 1 && <Pagination total={pages} />}
      </Shell>
    );
  }

  const [counts, { items, total, pageSize }, ratingMap] = await Promise.all([
    getWatchStatusCounts(),
    getWatchStatusPage(tab, page),
    getRatingMap(),
  ]);
  if (items.length === 0 && total > 0) {
    redirect(paths.watchlist(tab, Math.ceil(total / pageSize)));
  }

  const pages = Math.ceil(total / pageSize);
  const emptyText = WATCHLIST_TABS.find((t) => t.id === tab)?.emptyText;

  return (
    <Shell>
      <WatchlistTabBar tab={tab} counts={{ ...counts, rated: Object.keys(ratingMap).length }} />
      {items.length === 0 ? (
        <p className="py-16 text-center text-white/60">{emptyText}</p>
      ) : (
        <>
          <WatchStatusGrid items={items} ratingMap={ratingMap} />
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Shell>
  );
}

export default WatchlistView;
