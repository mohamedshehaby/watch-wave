import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getWatchlistHead, getWatchStatusCounts, getWatchStatusPage } from "@/lib/actions/watchStatus";
import { getRatingMap, getRatingsPage } from "@/lib/actions/ratings";
import { mapSettled } from "@/lib/tmdb/details";
import { getWhereToWatch } from "@/lib/tmdb/providers";
import { SERVICES_SCAN_MAX, prefsOf, servicesPage, withServices } from "@/lib/whereToWatch";
import RatedGrid from "@/features/ratings/RatedGrid";
import ServicesToggle from "@/features/media/ServicesToggle";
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

async function WatchlistView({ tab, page, services }: { tab: WatchlistTab; page: number; services?: "mine" }) {
  const user = await getCurrentUser();
  if (!user) redirect(paths.auth());
  // The Watchlist tab only; Watched and Rated are unchanged.
  const prefs = tab === "watchlist" ? withServices(prefsOf(user)) : null;
  const toggle = (on: boolean) =>
    tab === "watchlist" && (
      <div className="flex flex-wrap items-center gap-x-6">
        <ServicesToggle
          on={on}
          onHref={paths.watchlist("watchlist", 1, { services: "mine" })}
          offHref={paths.watchlist()}
          hasServices={prefs !== null}
        />
        <Link className="pb-2 text-sm text-white underline underline-offset-4" href={paths.pick(on ? { services: "mine" } : {})}>
          Pick for me
        </Link>
      </div>
    );

  if (services === "mine" && prefs) {
    // "On my services": the newest SERVICES_SCAN_MAX titles, 8 lookups at a time; a failed lookup is left out
    // (unknown is not "available"). The tab count stays the whole Watchlist.
    const [counts, head, ratingMap] = await Promise.all([
      getWatchStatusCounts(),
      getWatchlistHead(SERVICES_SCAN_MAX),
      getRatingMap(),
    ]);
    const scanned = await mapSettled(
      head,
      (row) => getWhereToWatch(row.mediaType === "movie" ? "movie" : "tv", row.tmdbId, prefs),
      (row) => `watch providers ${row.mediaType}:${row.tmdbId}`,
    );
    const matches = scanned.filter(({ value }) => value.yours?.length).map(({ item }) => item);
    const { items, pages, summary } = servicesPage(matches, counts.watchlist, page);
    if (items.length === 0 && pages > 0) redirect(paths.watchlist("watchlist", pages, { services: "mine" }));

    return (
      <Shell>
        <WatchlistTabBar tab={tab} counts={{ ...counts, rated: Object.keys(ratingMap).length }} />
        <div className="flex flex-col gap-1">
          {toggle(true)}
          {counts.watchlist > 0 && <p className="text-sm text-white/60">{summary}</p>}
        </div>
        {items.length === 0 ? (
          <p className="py-16 text-center text-white/60">
            {counts.watchlist > 0
              ? "None of your watchlist titles are on your services."
              : WATCHLIST_TABS.find((t) => t.id === tab)?.emptyText}
          </p>
        ) : (
          <>
            <WatchStatusGrid items={items} ratingMap={ratingMap} prefs={prefs} />
            {pages > 1 && <Pagination total={pages} />}
          </>
        )}
      </Shell>
    );
  }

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
      {toggle(false)}
      {items.length === 0 ? (
        <p className="py-16 text-center text-white/60">{emptyText}</p>
      ) : (
        <>
          <WatchStatusGrid items={items} ratingMap={ratingMap} prefs={prefs} />
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Shell>
  );
}

export default WatchlistView;
