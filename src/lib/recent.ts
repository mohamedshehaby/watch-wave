import { RECENT_KEY, RECENT_MAX, type MediaSummary, type RecentItem } from "@/lib/types";

/**
 * Recently-viewed storage. Deliberately free of React so every rule — the
 * dedupe key, the cap, the newest-first order, the corrupt-data handling —
 * is unit-testable on its own. Signed out, `RecentlyViewed` and
 * `RecordRecentlyViewed` are thin wrappers over `readRecent` and `recordRecent`
 * (plus `pickSummary`, `mergeRecent` and `isRecentItem` underneath); signed in
 * they use the `recentViews` server actions instead.
 *
 * `RECENT_VIEWS_QUERY_KEY` is the React Query key for the signed-in,
 * database-backed list (`getRecentViews`); the writer invalidates it.
 *
 * Every localStorage access is wrapped: the API throws outright in a Safari
 * private window and in any browser configured to block site data, and a
 * write can throw QuotaExceededError. A "recently viewed" row is a
 * convenience, so every failure degrades to "no history", never to an error.
 */

export const RECENT_VIEWS_QUERY_KEY = ["recentViews"] as const;

function storageKey(media: Pick<MediaSummary, "mediaType" | "id">): string {
  return `${media.mediaType}:${media.id}`;
}

/**
 * Whitelists the nine MediaSummary fields. Detail pages hold a MovieDetails /
 * TvShowDetails, which carry a lot more; storing those would bloat the key
 * and pin a shape this module does not own.
 *
 * `overview` is blanked because MediaCard, the only renderer of stored
 * entries, never reads it; the key stays so the MediaSummary shape (and
 * `isRecentItem`'s check against older entries) is unchanged. Genres are
 * capped at three to match list cards.
 */
export function pickSummary(media: MediaSummary): MediaSummary {
  return {
    mediaType: media.mediaType,
    id: media.id,
    title: media.title,
    overview: "",
    posterPath: media.posterPath,
    backdropPath: media.backdropPath,
    releaseDate: media.releaseDate,
    rating: media.rating,
    genres: media.genres.slice(0, 3),
  };
}

/** Newest first, deduped by `mediaType:id`, capped at RECENT_MAX. Pure. */
export function mergeRecent(existing: RecentItem[], entry: RecentItem): RecentItem[] {
  const key = storageKey(entry);
  return [entry, ...existing.filter((item) => storageKey(item) !== key)].slice(0, RECENT_MAX);
}

export function isRecentItem(value: unknown): value is RecentItem {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    (v.mediaType === "movie" || v.mediaType === "tv") &&
    typeof v.id === "number" &&
    typeof v.title === "string" &&
    typeof v.overview === "string" &&
    (typeof v.posterPath === "string" || v.posterPath === null) &&
    (typeof v.backdropPath === "string" || v.backdropPath === null) &&
    typeof v.releaseDate === "string" &&
    typeof v.rating === "number" &&
    Array.isArray(v.genres) &&
    typeof v.viewedAt === "string"
  );
}

/** Every stored entry, newest first. `[]` on any failure or corrupt data. */
export function readRecent(): RecentItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Filter rather than reject wholesale: one bad entry written by an older
    // build should not wipe the rest of the visitor's history.
    return parsed.filter(isRecentItem);
  } catch {
    return [];
  }
}

/** Records a visit. Silently does nothing if storage is unavailable. */
export function recordRecent(media: MediaSummary, viewedAt?: string): void {
  if (typeof window === "undefined") return;
  const entry: RecentItem = {
    ...pickSummary(media),
    viewedAt: viewedAt ?? new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(mergeRecent(readRecent(), entry)));
  } catch {
    // Quota exceeded, or site data blocked. Nothing to recover.
  }
}
