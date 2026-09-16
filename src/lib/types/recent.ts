import type { MediaSummary } from "./common";

/** A detail page the visitor opened, as stored in localStorage. */
export interface RecentItem extends MediaSummary {
  /** ISO-8601 timestamp of the visit. */
  viewedAt: string;
}

/**
 * localStorage key. Versioned so a future shape change can ship a new key and
 * ignore the old data rather than having to migrate it.
 */
export const RECENT_KEY = "ww:recent:v1";

/** How many entries are kept in storage. */
export const RECENT_MAX = 12;

/**
 * How many are rendered in the home page's row. One row at the grid's `lg`
 * breakpoint (`lg:grid-cols-4`), matching every sibling row on that page;
 * the rest of the 12 stay in storage for a future "see all" surface.
 */
export const RECENT_DISPLAY = 4;
