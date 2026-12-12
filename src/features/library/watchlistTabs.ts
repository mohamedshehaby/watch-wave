import type { WatchlistTab, WatchStateValue } from "@/lib/types";

/** `label` is a key of `library.client.tabs`, `emptyText` a key of `library.watchlist.empty`: never shown as is. */
export const WATCHLIST_TABS: readonly { id: WatchlistTab; label: WatchlistTab; emptyText: WatchlistTab }[] = [
  { id: "watchlist", label: "watchlist", emptyText: "watchlist" },
  { id: "watched", label: "watched", emptyText: "watched" },
  { id: "rated", label: "rated", emptyText: "rated" },
];

// Must agree with the default tab in `paths.watchlist` (the bare /watchlist URL).
export const DEFAULT_WATCHLIST_TAB: WatchlistTab = "watchlist";

export function parseWatchlistTab(raw: string | undefined): WatchlistTab {
  return WATCHLIST_TABS.find((t) => t.id === raw)?.id ?? DEFAULT_WATCHLIST_TAB;
}

export function isWatchState(value: unknown): value is WatchStateValue {
  return value === "watchlist" || value === "watched";
}
