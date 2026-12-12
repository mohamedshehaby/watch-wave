import React, { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import { paths } from "@/app/paths";
import { getWatchlistHead, getWatchStatusCounts } from "@/lib/actions/watchStatus";
import { isReleased, matchesPick, pickGenres, shuffle, toPickTitle, type PickQuery } from "@/lib/pick";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getRowDetails, mapSettled } from "@/lib/tmdb/details";
import { getWhereToWatch } from "@/lib/tmdb/providers";
import { todayIso } from "@/lib/utils";
import { SERVICES_SCAN_MAX, prefsOf, withServices, type WatchPrefs } from "@/lib/whereToWatch";
import PickCard from "./PickCard";
import PickFilters from "./PickFilters";

function Empty({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center text-ink/60">
      <p>{text}</p>
      <Link href={href} className="text-sm text-ink underline underline-offset-4">
        {link}
      </Link>
    </div>
  );
}

/** Everything behind the TMDB lookups. `prefs` is null without saved services. Exported for its tests. */
export async function PickResults({ query: asked, prefs }: { query: PickQuery; prefs: WatchPrefs | null }) {
  const [rows, counts, t] = await Promise.all([
    getWatchlistHead(SERVICES_SCAN_MAX),
    getWatchStatusCounts(),
    getTranslations("pick.page"),
  ]);
  // One pool for both lookups, as in WatchStatusGrid: failed details drop the title, failed providers its badge.
  const loaded = await mapSettled(
    rows,
    async (row) => {
      const [media, yours] = await Promise.all([
        getRowDetails(row),
        prefs &&
          getWhereToWatch(row.mediaType === "movie" ? "movie" : "tv", row.tmdbId, prefs).then(
            (found) => found.yours,
            (e: unknown) => {
              console.warn(`watch providers ${row.mediaType}:${row.tmdbId} unavailable`, e);
              return null;
            },
          ),
      ]);
      return { media, yours };
    },
    (row) => `pick ${row.mediaType}:${row.tmdbId}`,
  );
  // A TMDB outage: error.tsx offers "Try again" instead of claiming there is nothing to pick.
  if (rows.length > 0 && loaded.length === 0) throw new Error("Could not load any Watchlist title");

  const today = todayIso();
  const candidates = loaded
    .filter(({ value }) => isReleased(value.media, today))
    .map(({ value }) => toPickTitle(value.media, value.yours));
  const genres = pickGenres(candidates, asked.type);
  const query: PickQuery = {
    ...asked,
    genre: asked.genre && genres.includes(asked.genre) ? asked.genre : undefined,
    services: prefs ? asked.services : undefined,
  };
  if (query.services && candidates.length > 0 && candidates.every((title) => title.yours === null)) {
    throw new Error("Could not load where any Watchlist title streams");
  }
  const matches = shuffle(candidates.filter((title) => matchesPick(title, query)));

  const empty =
    rows.length === 0 ? (
      <Empty text={t("empty.noTitles")} href={paths.trending()} link={t("empty.noTitlesLink")} />
    ) : candidates.length === 0 ? (
      <Empty text={t("empty.unreleased")} href={paths.watchlist()} link={t("empty.unreleasedLink")} />
    ) : (
      <Empty text={t("empty.noMatches")} href={paths.pick()} link={t("empty.noMatchesLink")} />
    );

  return (
    <div className="flex flex-col gap-8">
      {candidates.length > 0 && <PickFilters query={query} genres={genres} hasServices={prefs !== null} />}
      {/* Keyed by the URL's filters: a filter change starts over, while the refresh after "Mark as watched"
          keeps the title on screen, so it can be undone, even when it was the last match. */}
      <PickCard key={paths.pick(asked)} titles={matches} empty={empty} />
      {counts.watchlist > SERVICES_SCAN_MAX && (
        <p className="text-sm text-ink/60">{t("capped", { count: SERVICES_SCAN_MAX })}</p>
      )}
    </div>
  );
}

async function PickView({ query }: { query: PickQuery }) {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));
  const t = await getTranslations("pick.page");

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{t("heading")}</h1>
      {/* Up to 200 titles to look up, slow only while TMDB's answers are not cached yet. */}
      <Suspense fallback={<p className="py-16 text-center text-ink/60">{t("loading")}</p>}>
        <PickResults query={query} prefs={withServices(prefsOf(user))} />
      </Suspense>
    </Container>
  );
}

export default PickView;
