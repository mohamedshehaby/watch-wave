/**
 * Shared parsing for the `?page=` search param and for numeric route
 * segments. Both were previously duplicated per page (`parsePage` verbatim in
 * the two genre pages, a bare `parseInt` in the list and search pages).
 *
 * The two helpers are deliberately asymmetric:
 *
 * - `parsePage` is lenient. A page number is only ever forwarded to TMDB as a
 *   number, so anything finite is safe; anything else falls back to page 1
 *   rather than sending `NaN` upstream.
 * - `parseId` is strict. An id selects a resource, so `Number()`'s acceptance
 *   of full JS numeric-literal syntax would let `/movies/genre/1e1` silently
 *   resolve genre 10. Callers map a `null` to `notFound()`.
 */

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. */
export function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

/** A run of ASCII digits and nothing else, else `null`. */
export function parseId(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  return Number(raw);
}
