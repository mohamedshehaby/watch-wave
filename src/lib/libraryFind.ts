import { z } from "zod";
import type { MediaType } from "@/lib/types";

/**
 * Finding a title in your own library (/watchlist, /favorites, /lists/[id]): `?q=`, `?type=` and `?sort=`.
 * Pure and client-safe; the database half is src/lib/queries/libraryRows.ts.
 */
export const FIND_MAX = 100;

/** `added` (newest first) is the default and never appears in a LibraryFind or a URL. */
export const LIBRARY_SORTS = ["added", "oldest", "title"] as const;
/** The Rated tab also sorts by the user's own rating. */
export const RATED_SORTS = [...LIBRARY_SORTS, "rating", "rating-asc"] as const;

export type LibrarySort = (typeof RATED_SORTS)[number];

export interface LibraryFind {
  q?: string;
  type?: MediaType;
  sort?: Exclude<LibrarySort, "added">;
}

// Postgres text cannot hold NUL (`?q=%00` would be a 500). Cut by code point, so no emoji is split.
const qSchema = z
  .string()
  .transform((s) => Array.from(s.replaceAll("\0", "").trim()).slice(0, FIND_MAX).join("").trim())
  .pipe(z.string().min(1));
const typeSchema = z.enum(["movie", "tv"]);

/**
 * Each field on its own: an invalid, repeated (an array) or default value is dropped, never an error. Also
 * what the server actions run on their `find` argument, so `raw` can be anything a client sends.
 */
export function parseLibraryFind(raw: unknown, sorts: readonly LibrarySort[] = LIBRARY_SORTS): LibraryFind {
  const { q, type, sort } = (raw ?? {}) as Record<string, unknown>;
  const find: LibraryFind = {};
  const parsedQ = qSchema.safeParse(q);
  if (parsedQ.success) find.q = parsedQ.data;
  const parsedType = typeSchema.safeParse(type);
  if (parsedType.success) find.type = parsedType.data;
  const known = sorts.find((s) => s === sort);
  if (known && known !== "added") find.sort = known;
  return find;
}

/** Whether `find` can leave titles out; a sort alone cannot. */
export const isFiltered = (find: LibraryFind) => Boolean(find.q || find.type);
