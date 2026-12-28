import { IMPORT_CONCURRENCY } from "@/lib/libraryImport";

// One budget per server instance for the bulk TMDB callers: an import batch's lookups (importRows) and the
// title-name lookups that follow a library write or an import batch (storeTitleNames in src/lib/titleNames.ts).
// Each has its own pool of IMPORT_CONCURRENCY workers, and a batch's names are fetched after its response, while
// the next batch is already looking its rows up: without one budget those are two pools, 8 requests in flight,
// twice what IMPORT_CONCURRENCY allows.
let free = IMPORT_CONCURRENCY;
const waiting: (() => void)[] = [];

/**
 * Runs `fn` in one of IMPORT_CONCURRENCY slots, first come first served (so neither caller starves the other).
 * Take a slot around the TMDB request(s) of one lookup, never around code that takes a slot itself: it would
 * wait for its own.
 */
// ponytail: per server instance, in memory. Two instances are two budgets; a shared counter is the upgrade if
// TMDB 429s ever show in the import's logs. A slot is held until its request settles, and tmdbFetch sets no
// timeout, so four hung requests stall every lookup of the instance until the runtime gives up on them; a
// timeout in tmdbFetch is the upgrade.
export async function withLookupSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (free > 0) free--;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next(); // the slot goes straight to the next in line
    else free++;
  }
}
