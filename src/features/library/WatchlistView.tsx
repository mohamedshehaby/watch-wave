import React from "react";
import { redirect } from "next/navigation";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getWatchStatusCounts, getWatchStatusPage } from "@/lib/actions/watchStatus";
import type { WatchlistTab, WatchStateValue } from "@/lib/types";
import WatchStatusGrid from "./WatchStatusGrid";
import WatchlistTabBar from "./WatchlistTabBar";
import { isWatchState, WATCHLIST_TABS } from "./watchlistTabs";

async function WatchlistView({ tab, page }: { tab: WatchlistTab; page: number }) {
  const user = await getCurrentUser();
  if (!user) redirect(paths.auth());

  // The "rated" tab belongs to the integration pass; until then it reads as the default.
  const status: WatchStateValue = isWatchState(tab) ? tab : "watchlist";
  const [counts, { items, total, pageSize }] = await Promise.all([
    getWatchStatusCounts(),
    getWatchStatusPage(status, page),
  ]);
  if (items.length === 0 && total > 0) redirect(paths.watchlist(tab));

  const pages = Math.ceil(total / pageSize);
  const emptyText = WATCHLIST_TABS.find((t) => t.id === tab)?.emptyText;

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Watchlist</h1>
      <WatchlistTabBar tab={tab} counts={counts} />
      {items.length === 0 ? (
        <p className="py-16 text-center text-white/60">{emptyText}</p>
      ) : (
        <>
          <WatchStatusGrid items={items} />
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Container>
  );
}

export default WatchlistView;
