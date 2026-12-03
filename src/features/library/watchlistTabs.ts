import type { WatchlistTab, WatchStateValue } from "@/lib/types";

export const WATCHLIST_TABS: readonly { id: WatchlistTab; label: string; emptyText: string }[] = [
  {
    id: "watchlist",
    label: "Watchlist",
    emptyText:
      "Your watchlist is empty. Use the bookmark on any movie or series to save it for later.",
  },
  { id: "watched", label: "Watched", emptyText: "Nothing marked as watched yet." },
  { id: "rated", label: "Rated", emptyText: "You haven't rated anything yet." },
];

// Must agree with the default tab in `paths.watchlist` (the bare /watchlist URL).
export const DEFAULT_WATCHLIST_TAB: WatchlistTab = "watchlist";

export function parseWatchlistTab(raw: string | undefined): WatchlistTab {
  return WATCHLIST_TABS.find((t) => t.id === raw)?.id ?? DEFAULT_WATCHLIST_TAB;
}

export function isWatchState(value: unknown): value is WatchStateValue {
  return value === "watchlist" || value === "watched";
}
