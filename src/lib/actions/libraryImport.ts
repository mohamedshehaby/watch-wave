"use server";

import { currentUserId } from "@/lib/auth/currentUserId";
import { allowImportBatch } from "@/lib/authTokens";
import db from "@/lib/db";
import { importInputSchema } from "@/lib/libraryImportSchema";
import { posterPathSchema, titleSchema } from "@/lib/librarySchemas";
import {
  IMPORT_CONCURRENCY,
  importedAt,
  pickFindResult,
  pickMovieMatch,
  planImport,
  type FindResult,
  type ImportResult,
  type ImportRow,
  type ImportTarget,
  type MatchedRow,
} from "@/lib/libraryImport";
import { TmdbError } from "@/lib/tmdb/client";
import { mapSettled } from "@/lib/tmdb/details";
import { findByImdbId, findByTmdbId } from "@/lib/tmdb/externalIds";
import { withLookupSlot } from "@/lib/tmdb/lookupSlots";
import { searchMovies } from "@/lib/tmdb/search";
import { rememberTitleNames, type TitleName } from "@/lib/titleNames";
import type { ImportCandidate, MediaType, Unauthenticated } from "@/lib/types";

type Lookup = { status: "matched"; candidate: ImportCandidate } | { status: "notFound" | "ambiguous" | "episode" | "failed" };
type Fetched = { find: FindResult } | { match: Lookup } | { error: unknown };

const lookupKey = (row: ImportRow) =>
  "imdbId" in row ? row.imdbId : "tmdbId" in row ? `${row.mediaType}:${row.tmdbId}` : JSON.stringify([row.name, row.year ?? null]);

/** A Trakt row's TMDB id is only a claim: the title must exist on TMDB, which also supplies its name and poster. */
async function matchTmdbId(mediaType: MediaType, tmdbId: number): Promise<Lookup> {
  try {
    const candidate = await findByTmdbId(mediaType, tmdbId);
    return candidate.title || candidate.originalTitle ? { status: "matched", candidate } : { status: "notFound" };
  } catch (error) {
    // Gone from TMDB is an answer; anything else is a failure to retry.
    if (error instanceof TmdbError && error.status === 404) return { status: "notFound" };
    throw error;
  }
}

async function matchLetterboxd(name: string, year?: number): Promise<Lookup> {
  if (year !== undefined) {
    const first = pickMovieMatch(name, await searchMovies(name, year), year);
    if (first.status !== "none") return first;
  }
  const second = pickMovieMatch(name, await searchMovies(name), year);
  return second.status === "none" ? { status: "notFound" } : second;
}

/**
 * One TMDB lookup per distinct IMDb id, TMDB id or name+year, IMPORT_CONCURRENCY at a time; a throw is "failed",
 * not "not found". Each lookup runs in a lookup slot: the page sends the next batch as soon as it has this one's
 * answer, while this one's title names are still being fetched (rememberTitleNames below, after the response),
 * and the two together must stay IMPORT_CONCURRENCY requests in flight.
 */
async function lookUp(rows: ImportRow[]): Promise<Lookup[]> {
  const unique = new Map<string, ImportRow>();
  for (const row of rows) if (!unique.has(lookupKey(row))) unique.set(lookupKey(row), row);
  const fetched = await mapSettled<ImportRow, Fetched>(
    Array.from(unique.values()),
    async (row) => {
      try {
        return await withLookupSlot<Fetched>(async () => {
          if ("imdbId" in row) return { find: await findByImdbId(row.imdbId) };
          if ("tmdbId" in row) return { match: await matchTmdbId(row.mediaType, row.tmdbId) };
          return { match: await matchLetterboxd(row.name, row.year) };
        });
      } catch (error) {
        return { error };
      }
    },
    () => "import lookup", // never used: the function above does not throw
    IMPORT_CONCURRENCY,
  );
  const byKey = new Map(fetched.map(({ item, value }) => [lookupKey(item), value]));
  const errors = fetched.flatMap(({ value }) => ("error" in value ? [value.error] : []));
  if (errors.length) {
    // One line per batch, never a title: a TmdbError's URL carries the searched name, so only its status is logged.
    const first = errors[0];
    const what = first instanceof TmdbError ? `TMDB ${first.status}` : first instanceof Error ? `${first.name}: ${first.message}` : "unknown error";
    console.warn(`import: ${errors.length} of ${unique.size} lookups failed (first: ${what})`);
  }
  return rows.map((row) => {
    const value = byKey.get(lookupKey(row));
    if (!value || "error" in value) return { status: "failed" };
    if ("match" in value) return value.match;
    return pickFindResult(value.find, "tv" in row ? row.tv : undefined);
  });
}

const byType = (keys: { mediaType: MediaType; tmdbId: number }[]) =>
  (["movie", "tv"] as const).map((mediaType) => ({
    mediaType,
    tmdbId: { in: keys.filter((k) => k.mediaType === mediaType).map((k) => k.tmdbId) },
  }));

/**
 * Imports one batch (at most 100 rows) into the signed-in user's Ratings and Watchlist/Watched, add-only and
 * idempotent: zod, then the session, then the per-user throttle, then TMDB, then one transaction. Titles and
 * posters come only from TMDB. Answers one status per row; a database failure throws (the page re-sends).
 */
export async function importRows(input: {
  target: ImportTarget;
  rows: ImportRow[];
}): Promise<{ results: ImportResult[] } | Unauthenticated | { error: "rateLimited" }> {
  const { target, rows } = importInputSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  if (!(await allowImportBatch(userId))) return { error: "rateLimited" };

  const lookups = await lookUp(rows);
  const now = new Date();
  const matched: MatchedRow[] = [];
  // The batch's lookups were made in English, so TMDB's English title is already here: only the other
  // language is fetched, after the response, at most once per matched title (100 a batch), in the lookup
  // slots the next batch's lookups use too.
  const english: TitleName[] = [];
  lookups.forEach((lookup, i) => {
    if (lookup.status !== "matched") return;
    const { candidate } = lookup;
    if (candidate.title) english.push({ mediaType: candidate.mediaType, tmdbId: candidate.tmdbId, locale: "en", title: candidate.title });
    matched.push({
      row: rows[i].row,
      mediaType: candidate.mediaType,
      tmdbId: candidate.tmdbId,
      title: titleSchema.parse(candidate.title || candidate.originalTitle),
      posterPath: posterPathSchema.parse(candidate.posterPath),
      rating: rows[i].rating,
      at: importedAt(rows[i].date, now),
    });
  });
  const saved = matched.length ? await save(userId, target, matched) : [];
  rememberTitleNames(matched, english);
  let next = 0;
  return {
    results: lookups.map((lookup, i) => (lookup.status === "matched" ? saved[next++] : { row: rows[i].row, status: lookup.status })),
  };
}

/** Reads what the user already has for the matched titles, plans the add-only merge, writes it in one transaction. */
async function save(userId: string, target: ImportTarget, matched: MatchedRow[]): Promise<ImportResult[]> {
  const where = { userId, OR: byType(matched) };
  const [ratingRows, statusRows] = await Promise.all([
    target === "ratings" ? db.rating.findMany({ where, select: { mediaType: true, tmdbId: true, value: true } }) : [],
    db.watchStatus.findMany({ where, select: { mediaType: true, tmdbId: true, status: true } }),
  ]);
  const plan = planImport(
    target,
    matched,
    new Map(ratingRows.map((r) => [`${r.mediaType}:${r.tmdbId}`, r.value])),
    new Map(statusRows.map((s) => [`${s.mediaType}:${s.tmdbId}`, s.status === "WATCHED" ? "watched" : "watchlist"])),
  );

  // skipDuplicates (ON CONFLICT DO NOTHING) makes a race with a click in another tab harmless. An upgrade
  // deletes the Watchlist row and re-creates it as Watched, because updateMany cannot set a date per row.
  const ops = [];
  if (plan.ratings.length) {
    ops.push(db.rating.createMany({ data: plan.ratings.map((r) => ({ userId, ...r })), skipDuplicates: true }));
  }
  if (plan.upgrades.length) {
    ops.push(db.watchStatus.deleteMany({ where: { userId, status: "WATCHLIST", OR: byType(plan.upgrades) } }));
  }
  const statuses = [
    ...plan.watched.map((w) => ({ userId, ...w, status: "WATCHED" as const })),
    ...plan.watchlist.map((w) => ({ userId, ...w, status: "WATCHLIST" as const })),
  ];
  if (statuses.length) ops.push(db.watchStatus.createMany({ data: statuses, skipDuplicates: true }));
  if (ops.length) await db.$transaction(ops);
  return plan.results;
}
