import type { MediaType, WatchStateValue } from "@/lib/types";

/**
 * Newest rows per status that the browse-card marks read. An import file holds at most 10,000 rows,
 * so one file is always covered; past the cap the oldest titles simply carry no mark.
 */
export const SEEN_KEYS_MAX = 10_000;
/** How long the browser keeps the keys before a card mounting reads them again. */
export const SEEN_STALE_MS = 30 * 60_000;

/** What `getSeenKeys` sends: `"movie:603"` keys, the same shape `getWatchedKeys` uses. */
export type SeenKeys = { watched: string[]; watchlist: string[] };
export type SeenMap = ReadonlyMap<string, WatchStateValue>;

export const seenQueryKey = (userId: string) => ["seenKeys", userId] as const;
export const seenKey = (mediaType: MediaType, tmdbId: number) => `${mediaType}:${tmdbId}`;

/** Watched wins when a key is somehow in both lists. */
export function toSeenMap({ watched, watchlist }: SeenKeys): SeenMap {
  const map = new Map<string, WatchStateValue>();
  for (const key of watchlist) map.set(key, "watchlist");
  for (const key of watched) map.set(key, "watched");
  return map;
}

/** A copy with one title's confirmed status; `null` removes it. */
export function withSeen(map: SeenMap, key: string, status: WatchStateValue | null): SeenMap {
  const next = new Map(map);
  if (status) next.set(key, status);
  else next.delete(key);
  return next;
}

export function watchedCount(map: SeenMap, keys: string[]): number {
  return keys.filter((key) => map.get(key) === "watched").length;
}
