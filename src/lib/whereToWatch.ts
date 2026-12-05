import type { WatchProvider } from "@/lib/types";

/**
 * Where to watch: pure, client-safe rules. A signed-in user saves one country (`User.watchRegion`) and a set
 * of TMDB provider ids (`User.watchProviderIds`, written only by `setWatchPrefs`, deduped and sorted).
 */

/** Most services a user can save. */
export const MAX_SERVICES = 50;
/** "On my services" on the Watchlist tab checks only this many of the newest titles. */
export const SERVICES_SCAN_MAX = 200;
/** Matches per page, the Watchlist tab's page size. */
const SERVICES_PAGE_SIZE = 20;

export type WatchPrefs = { region: string; providerIds: number[] };

/** One service the settings form offers. */
export type ServiceOption = Pick<WatchProvider, "id" | "name" | "logoPath">;

/** The viewer's saved country and services, or null when no country is saved (ids alone count as none). */
export function prefsOf(
  user: { watchRegion: string | null; watchProviderIds: number[] } | null | undefined,
): WatchPrefs | null {
  if (!user?.watchRegion) return null;
  return { region: user.watchRegion, providerIds: user.watchProviderIds };
}

/** Prefs that name at least one service, the only kind that can filter anything. */
export function withServices(prefs: WatchPrefs | null): WatchPrefs | null {
  return prefs && prefs.providerIds.length > 0 ? prefs : null;
}

/**
 * One page of the Watchlist titles that are on the user's services (`matches`, already narrowed from the
 * newest SERVICES_SCAN_MAX), plus the line under the switch. `watchlistTotal` is the whole tab's count.
 */
export function servicesPage<T>(matches: T[], watchlistTotal: number, page: number) {
  const pages = Math.ceil(matches.length / SERVICES_PAGE_SIZE);
  const items = matches.slice((page - 1) * SERVICES_PAGE_SIZE, page * SERVICES_PAGE_SIZE);
  const summary =
    watchlistTotal > SERVICES_SCAN_MAX
      ? `${matches.length} among your ${SERVICES_SCAN_MAX} most recently added titles`
      : `${matches.length} of your ${watchlistTotal} ${watchlistTotal === 1 ? "title" : "titles"}`;
  return { items, pages, summary };
}

/**
 * A country's English name ("GB" -> "United Kingdom"), or the code itself. Call it on the server only and
 * pass the string down: Node's and the browser's ICU data can name a country differently (a #418 waiting).
 */
export function regionName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
