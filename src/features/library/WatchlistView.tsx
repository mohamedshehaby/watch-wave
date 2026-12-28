import { getLocale, getTranslations } from "next-intl/server";
import React from "react";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getWatchlistHead, getWatchStatusCounts, getWatchStatusPage } from "@/lib/actions/watchStatus";
import { getRatingMap, getRatingsPage } from "@/lib/actions/ratings";
import { isFiltered, type LibraryFind } from "@/lib/libraryFind";
import { mapSettled } from "@/lib/tmdb/details";
import { getWhereToWatch } from "@/lib/tmdb/providers";
import { SERVICES_SCAN_MAX, prefsOf, servicesPage, withServices } from "@/lib/whereToWatch";
import RatedGrid from "@/features/ratings/RatedGrid";
import ServicesToggle from "@/features/media/ServicesToggle";
import type { WatchlistTab } from "@/lib/types";
import LibraryToolbar from "./LibraryToolbar";
import { libraryHref } from "./libraryHref";
import WatchStatusGrid from "./WatchStatusGrid";
import WatchlistTabBar from "./WatchlistTabBar";

function Shell({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{heading}</h1>
      {children}
    </Container>
  );
}

async function WatchlistView({
  tab,
  page,
  services,
  find = {},
}: {
  tab: WatchlistTab;
  page: number;
  services?: "mine";
  find?: LibraryFind;
}) {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));
  // The reads take the page's language: a search matches either language, title order follows this one.
  const [t, locale] = await Promise.all([getTranslations("library.watchlist"), getLocale()]);
  const heading = t("heading");
  // The Watchlist tab only; Watched and Rated are unchanged.
  const prefs = tab === "watchlist" ? withServices(prefsOf(user)) : null;
  const filtered = isFiltered(find);
  // A page in title order must not store the names it shows: they are that order's keys (rememberShownTitles).
  const titleOrder = find.sort === "title";
  // `services` survives only where it does something.
  const target = { page: "watchlist", tab, services: prefs ? services : undefined } as const;
  const toggle = (on: boolean) =>
    tab === "watchlist" && (
      <div className="flex flex-wrap items-center gap-x-6">
        <ServicesToggle
          on={on}
          onHref={libraryHref({ ...target, services: "mine" }, find)}
          offHref={libraryHref({ ...target, services: undefined }, find)}
          hasServices={prefs !== null}
        />
        <Link className="pb-2 text-sm text-ink underline underline-offset-4" href={paths.pick(on ? { services: "mine" } : {})}>
          {t("pickForMe")}
        </Link>
      </div>
    );

  if (services === "mine" && prefs) {
    // "On my services": the first SERVICES_SCAN_MAX titles `find` matches, 8 lookups at a time; a failed lookup is
    // left out (unknown is not "available"). The tab count stays the whole Watchlist.
    const [counts, head, ratingMap] = await Promise.all([
      getWatchStatusCounts(),
      getWatchlistHead(SERVICES_SCAN_MAX, find, locale),
      getRatingMap(),
    ]);
    const scanned = await mapSettled(
      head,
      (row) => getWhereToWatch(row.mediaType === "movie" ? "movie" : "tv", row.tmdbId, prefs),
      (row) => `watch providers ${row.mediaType}:${row.tmdbId}`,
    );
    const matches = scanned.filter(({ value }) => value.yours?.length).map(({ item }) => item);
    // A full head may have left matching titles unchecked, so it counts as past the limit: no extra count query.
    const total = !filtered ? counts.watchlist : head.length < SERVICES_SCAN_MAX ? head.length : Infinity;
    const { items, pages, summary } = servicesPage(matches, total, page, find);
    const tServices = await getTranslations("shared.services");
    if (items.length === 0 && pages > 0) redirect(await localized(libraryHref(target, find, pages)));

    return (
      <Shell heading={heading}>
        <WatchlistTabBar tab={tab} counts={{ ...counts, rated: Object.keys(ratingMap).length }} />
        <div className="flex flex-col gap-1">
          {toggle(true)}
          {total > 0 && <p className="text-sm text-ink/60">{tServices(summary.kind, summary)}</p>}
        </div>
        {counts.watchlist > 0 && (
          <LibraryToolbar target={target} find={find} matches={total === 0 ? 0 : undefined} />
        )}
        {counts.watchlist > 0 && total === 0 ? null : items.length === 0 ? (
          <p className="py-16 text-center text-ink/60">
            {counts.watchlist > 0
              ? t("noneOnServices", { filtered: filtered ? "yes" : "no" })
              : t(`empty.${tab}`)}
          </p>
        ) : (
          <>
            <WatchStatusGrid items={items} ratingMap={ratingMap} prefs={prefs} titleOrder={titleOrder} />
            {pages > 1 && <Pagination total={pages} />}
          </>
        )}
      </Shell>
    );
  }

  if (tab === "rated") {
    const [counts, { items, total, pageSize }, ratingMap] = await Promise.all([
      getWatchStatusCounts(),
      getRatingsPage(page, find, locale),
      // Filtered, the page's total is no longer the tab's count.
      filtered ? getRatingMap() : null,
    ]);
    if (items.length === 0 && total > 0) redirect(await localized(libraryHref(target, find, Math.ceil(total / pageSize))));
    const rated = ratingMap ? Object.keys(ratingMap).length : total;
    const pages = Math.ceil(total / pageSize);
    return (
      <Shell heading={heading}>
        <WatchlistTabBar tab={tab} counts={{ ...counts, rated }} />
        {rated > 0 && <LibraryToolbar target={target} find={find} matches={total} />}
        {(total > 0 || rated === 0) && <RatedGrid rows={items} titleOrder={titleOrder} />}
        {pages > 1 && <Pagination total={pages} />}
      </Shell>
    );
  }

  const [counts, { items, total, pageSize }, ratingMap] = await Promise.all([
    getWatchStatusCounts(),
    getWatchStatusPage(tab, page, find, locale),
    getRatingMap(),
  ]);
  if (items.length === 0 && total > 0) {
    redirect(await localized(libraryHref(target, find, Math.ceil(total / pageSize))));
  }

  const pages = Math.ceil(total / pageSize);
  const emptyText = t(`empty.${tab}`);

  return (
    <Shell heading={heading}>
      <WatchlistTabBar tab={tab} counts={{ ...counts, rated: Object.keys(ratingMap).length }} />
      {toggle(false)}
      {counts[tab] > 0 && <LibraryToolbar target={target} find={find} matches={total} />}
      {counts[tab] > 0 && total === 0 ? null : items.length === 0 ? (
        <p className="py-16 text-center text-ink/60">{emptyText}</p>
      ) : (
        <>
          <WatchStatusGrid items={items} ratingMap={ratingMap} prefs={prefs} titleOrder={titleOrder} />
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Shell>
  );
}

export default WatchlistView;
