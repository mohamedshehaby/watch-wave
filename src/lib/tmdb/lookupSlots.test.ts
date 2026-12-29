import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  after: [] as (() => Promise<void>)[],
  findByImdbId: vi.fn(),
  tmdbFetch: vi.fn(),
  executeRaw: vi.fn(),
}));
vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => void m.after.push(fn) }));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: async () => "user1" }));
vi.mock("@/lib/authTokens", () => ({ allowImportBatch: async () => true }));
vi.mock("@/lib/db", () => ({
  default: {
    rating: { findMany: async () => [], createMany: () => "ratings" },
    watchStatus: { findMany: async () => [], createMany: () => "statuses", deleteMany: () => "deleted" },
    $transaction: async () => [],
    $executeRaw: m.executeRaw,
  },
}));
vi.mock("@/lib/tmdb/externalIds", () => ({ findByImdbId: m.findByImdbId, findByTmdbId: vi.fn() }));
vi.mock("@/lib/tmdb/search", () => ({ searchMovies: vi.fn() }));
vi.mock("@/lib/tmdb/client", async (original) => ({ ...(await original<typeof import("@/lib/tmdb/client")>()), tmdbFetch: m.tmdbFetch }));

import { importRows } from "@/lib/actions/libraryImport";
import { IMPORT_CONCURRENCY } from "@/lib/libraryImport";
import { storeTitleNames } from "@/lib/titleNames";
import { LOOKUP_BACKLOG_MAX, LookupBacklogError, withLookupSlot } from "@/lib/tmdb/lookupSlots";

/** A task that reports when it starts and ends only when told to. */
function task(log: string[], name: string) {
  let finish!: (fail?: boolean) => void;
  const done = new Promise<string>((resolve, reject) => {
    finish = (fail) => (fail ? reject(new Error(name)) : resolve(name));
  });
  const run = () => {
    log.push(name);
    return done;
  };
  return { run, finish };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  m.after.length = 0;
  m.executeRaw.mockResolvedValue(1);
});

describe("withLookupSlot", () => {
  it("runs IMPORT_CONCURRENCY at a time and gives a freed slot to the one that has waited longest", async () => {
    const started: string[] = [];
    const tasks = Array.from({ length: IMPORT_CONCURRENCY + 3 }, (_, i) => task(started, `t${i}`));
    const results = tasks.map((t) => withLookupSlot(t.run));
    await settle();
    expect(started).toEqual(["t0", "t1", "t2", "t3"]);
    tasks[2].finish();
    await settle();
    expect(started).toEqual(["t0", "t1", "t2", "t3", "t4"]);
    tasks[0].finish();
    tasks[1].finish();
    await settle();
    expect(started).toEqual(["t0", "t1", "t2", "t3", "t4", "t5", "t6"]);
    for (const t of tasks) t.finish();
    expect(await Promise.all(results)).toEqual(["t0", "t1", "t2", "t3", "t4", "t5", "t6"]);
  });

  it("a task that throws, now or later, gives its slot back", async () => {
    const started: string[] = [];
    const failing = Array.from({ length: IMPORT_CONCURRENCY }, (_, i) => task(started, `f${i}`));
    const failed = failing.map((t) => withLookupSlot(t.run).catch((error: Error) => `threw ${error.message}`));
    const thrown = withLookupSlot(() => {
      throw new Error("at once");
    }).catch((error: Error) => `threw ${error.message}`);
    for (const t of failing) t.finish(true);
    expect(await Promise.all([...failed, thrown])).toEqual(["threw f0", "threw f1", "threw f2", "threw f3", "threw at once"]);
    // Every slot is free again: four more start at once.
    const next = Array.from({ length: IMPORT_CONCURRENCY }, (_, i) => task(started, `n${i}`));
    const results = next.map((t) => withLookupSlot(t.run));
    await settle();
    expect(started.slice(-IMPORT_CONCURRENCY)).toEqual(["n0", "n1", "n2", "n3"]);
    for (const t of next) t.finish();
    await Promise.all(results);
  });
});

describe("a full queue", () => {
  it("refuses a droppable lookup without running it, drops title names, and still queues an import's lookup", async () => {
    const started: string[] = [];
    const tasks = Array.from({ length: IMPORT_CONCURRENCY + LOOKUP_BACKLOG_MAX }, (_, i) => task(started, `q${i}`));
    // One short of full: a droppable lookup still queues.
    const results = tasks.slice(0, -1).map((t) => withLookupSlot(t.run, true));
    results.push(withLookupSlot(tasks.at(-1)!.run, true));
    await settle();
    expect(started).toHaveLength(IMPORT_CONCURRENCY);

    const dropped = vi.fn(async () => "ran");
    await expect(withLookupSlot(dropped, true)).rejects.toBeInstanceOf(LookupBacklogError);
    expect(dropped).not.toHaveBeenCalled();

    // What a library write's names do then: no TMDB request, one warning, nothing stored, no throw.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(storeTitleNames([{ mediaType: "movie", tmdbId: 550 }])).resolves.toBeUndefined();
    expect(m.tmdbFetch).not.toHaveBeenCalled();
    expect(m.executeRaw).not.toHaveBeenCalled();
    expect(warn.mock.calls).toEqual([["title names: 2 of 2 lookups failed (first: LookupBacklogError)"]]);
    warn.mockRestore();

    // An import's lookup (not droppable) waits its turn, behind everything already queued.
    const imported = withLookupSlot(async () => "imported");
    for (const t of tasks) t.finish();
    expect(await imported).toBe("imported");
    expect(await Promise.all(results)).toHaveLength(tasks.length);
    expect(started).toHaveLength(tasks.length);
    // Drained: a droppable lookup runs again.
    expect(await withLookupSlot(dropped, true)).toBe("ran");
  });
});

describe("an import and its title names", () => {
  it("a batch's lookups and the names of the batch before it are never more than four TMDB requests in flight", async () => {
    let inFlight = 0;
    let peak = 0;
    const calls = { lookups: 0, names: 0 };
    const request = async <T,>(kind: keyof typeof calls, answer: T) => {
      calls[kind]++;
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      inFlight--;
      return answer;
    };
    m.findByImdbId.mockImplementation((id: string) => {
      const tmdbId = Number(id.slice(2));
      const movie = { mediaType: "movie", tmdbId, title: `Film ${tmdbId}`, originalTitle: `Film ${tmdbId}`, posterPath: null, year: 2000, voteCount: 1 };
      return request("lookups", { movies: [movie], tv: [], episode: false });
    });
    m.tmdbFetch.mockImplementation((path: string) => request("names", { title: `فيلم ${path}` }));
    const batch = (from: number) => ({
      target: "watchlist" as const,
      rows: Array.from({ length: 12 }, (_, i) => ({ row: i + 2, imdbId: `tt${from + i}` })),
    });

    await importRows(batch(1000));
    expect(m.after).toHaveLength(1); // the first batch's names, not fetched yet
    expect(calls).toEqual({ lookups: 12, names: 0 });
    peak = 0;
    // What the import page causes: the next batch is sent as soon as the answer is in, while the names of the
    // batch before it are being fetched after its response.
    const [, second] = await Promise.all([m.after[0](), importRows(batch(2000))]);
    expect(calls).toEqual({ lookups: 24, names: 12 });
    expect(peak).toBe(IMPORT_CONCURRENCY);
    // Sharing the slots changes when a lookup runs, never what the batch answers: every row was imported.
    expect("results" in second && second.results.map((r) => r.status)).toEqual(Array(12).fill("added"));
    // The first batch's names were stored: its 12 English titles from the lookups and the 12 fetched ones.
    expect(m.executeRaw).toHaveBeenCalledTimes(1);
  });
});
