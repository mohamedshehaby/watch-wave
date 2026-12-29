import { IMPORT_CONCURRENCY } from "@/lib/libraryImport";

// One budget per server instance for the bulk TMDB callers: an import batch's lookups (importRows) and the
// title-name lookups that follow a library write or an import batch (storeTitleNames in src/lib/titleNames.ts).
// Each has its own pool of IMPORT_CONCURRENCY workers, and a batch's names are fetched after its response, while
// the next batch is already looking its rows up: without one budget those are two pools, 8 requests in flight,
// twice what IMPORT_CONCURRENCY allows.
let free = IMPORT_CONCURRENCY;
const waiting: (() => void)[] = [];

/**
 * How many lookups may wait before a droppable one is refused. Title-name lookups are droppable (the grids
 * and the backfill script fill a missing name later); an import's lookups never are. One storeTitleNames
 * call has at most IMPORT_CONCURRENCY lookups waiting whatever its size, so the queue only gets this long
 * when some 50 of them (library writes, import batches) are in progress on one instance at once.
 */
export const LOOKUP_BACKLOG_MAX = 200;
/** A droppable lookup that found the queue full. It never ran and never held a slot. */
export class LookupBacklogError extends Error {
  constructor() {
    super("lookup backlog full");
    this.name = "LookupBacklogError";
  }
}

/**
 * Runs `fn` in one of IMPORT_CONCURRENCY slots, first come first served (so neither caller starves the other).
 * Take a slot around the TMDB request(s) of one lookup, never around code that takes a slot itself: it would
 * wait for its own.
 *
 * `droppable`: with LOOKUP_BACKLOG_MAX lookups already waiting, reject with LookupBacklogError instead of
 * queueing. Every library write schedules title-name lookups after its response and no library write is
 * rate limited, so without this one account writing in a loop grows the queue without bound, and an import
 * batch on the same instance, which waits for its slots before it answers, waits behind all of it.
 */
// ponytail: the cap bounds the queue, not the account. One account can still keep the four slots busy on
// an instance (about what four open detail pages of unknown ids cost TMDB) and make other writes' names
// be dropped until a grid or the backfill fills them. A per-user hourly limit (AUTH_LIMITS, consumed in
// storeTitleNames) is the upgrade; it needs the user id passed through rememberTitleNames' six callers.
// ponytail: per server instance, in memory. It bounds an import only where the request for batch N+1 lands in
// the instance that is still fetching batch N's names: one long-lived server, or a host that gives concurrent
// requests to a running instance. Where every concurrent request gets an instance of its own, the two are two
// budgets and 8 requests are in flight again; if TMDB 429s ever show in the import's logs, the upgrades are a
// counter in the database (as allowTunerLease keeps one) or storing only the English names at import.
// A slot is held until its request settles, and tmdbFetch sets no timeout, so four hung requests stall every
// lookup of the instance until the runtime gives up on them; a timeout in tmdbFetch is the upgrade.
export async function withLookupSlot<T>(fn: () => Promise<T>, droppable = false): Promise<T> {
  if (free > 0) free--;
  else if (droppable && waiting.length >= LOOKUP_BACKLOG_MAX) throw new LookupBacklogError();
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next(); // the slot goes straight to the next in line
    else free++;
  }
}
