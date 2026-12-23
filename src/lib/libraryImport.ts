import { z } from "zod";
import { CsvError, parseCsv } from "@/lib/csv";
import type { ImportCandidate, LibraryMedia, MediaType, WatchStateValue } from "@/lib/types";
import { todayIso } from "@/lib/utils";

// Library import rules, shared by the /import page (reading files, mapping rows, batching) and the importRows
// action (input schema, matching, the write plan); a "use server" file can only export async functions.

export const MAX_IMPORT_ROWS = 10_000;
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
export const IMPORT_BATCH = 100;
// ponytail: 4 lookups at a time is 16-40 TMDB calls/s per import, under TMDB's ~50/s per IP; a calibration
// knob, raise it once production logs show no 429s.
export const IMPORT_CONCURRENCY = 4;
export const IMDB_ID = /^tt\d{1,10}$/;
const NAME_MAX = 300;
const DATE_FLOOR = "1990-01-01";
const DOMINANCE = 10;

export type ImportTarget = "ratings" | "watched" | "watchlist";
export type ImportSource = "imdb" | "letterboxd" | "trakt";

/**
 * One row as the page sends it: an IMDb id, a TMDB id with its media type (a Trakt row without an IMDb id), or
 * a movie's name and year. Never a title to store.
 */
export type ImportRow =
  | { row: number; imdbId: string; tv?: boolean; rating?: number; date?: string }
  | { row: number; tmdbId: number; mediaType: MediaType; rating?: number; date?: string }
  | { row: number; name: string; year?: number; rating?: number; date?: string };

/** TMDB ids are small positive integers; the cap only keeps nonsense out of a request path. */
const TMDB_ID_MAX = 100_000_000;
const validTmdbId = (id: unknown): id is number => typeof id === "number" && Number.isInteger(id) && id >= 1 && id <= TMDB_ID_MAX;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const common = {
  row: z.number().int().min(2).max(MAX_IMPORT_ROWS + 1),
  rating: z.number().int().min(1).max(10).optional(),
  date: day.optional(),
};

export const importInputSchema = z
  .object({
    target: z.enum(["ratings", "watched", "watchlist"]),
    rows: z
      .array(
        z.union([
          z.object({ ...common, imdbId: z.string().regex(IMDB_ID), tv: z.boolean().optional() }),
          z.object({ ...common, tmdbId: z.number().int().min(1).max(TMDB_ID_MAX), mediaType: z.enum(["movie", "tv"]) }),
          z.object({ ...common, name: z.string().trim().min(1).max(NAME_MAX), year: z.number().int().min(1870).max(2100).optional() }),
        ]),
      )
      .min(1)
      .max(IMPORT_BATCH),
  })
  .refine(({ target, rows }) => target !== "ratings" || rows.every((r) => r.rating !== undefined), {
    message: "A ratings row needs a rating",
  });

export type ImportStatus = "added" | "already" | "kept" | "notFound" | "ambiguous" | "episode" | "failed";
export type ImportResult = { row: number; status: ImportStatus; yours?: number };

// ---- Reading files (browser) ----

export type SkipReason = "unreadable" | "episode" | "notTitle" | "noId";

/** A data row of a file: what the report shows, plus what is sent (`send`) or why it is not (`skip`). */
export type FileRow = { row: number; title: string; year: string; imdbId: string; send?: ImportRow; skip?: SkipReason };

/** Why a file is refused, as a code the page translates (`import.client.refusals.<code>`), never a sentence. */
export type ImportRefusal =
  | { code: "unknown" | "zip" | "letterboxdOther" | "empty" | "tooBig" | "unreadable" | "damagedJson" }
  | { code: "damaged"; values: { row: number } }
  | { code: "tooManyRows" | "tooManyEntries"; values: { rows: number } };
/** A warning on an accepted file (`import.client.warnings.<code>`). */
export type ImportWarning = { code: "encoding" };

export type ImportFile =
  | { ok: false; name: string; error: ImportRefusal }
  | {
      ok: true;
      name: string;
      source: ImportSource;
      label: string;
      /** Ratings files are fixed to "ratings"; a list's default comes from its name and may be absent. */
      target?: ImportTarget;
      fixed: boolean;
      rows: FileRow[];
      warning?: ImportWarning;
    };

/** The file's kind, or a refusal, from its first bytes and header. */
export function analyzeImportFile(name: string, text: string, today: string): ImportFile {
  const refuse = (error: ImportRefusal): ImportFile => ({ ok: false, name, error });
  if (text.startsWith("PK\u0003\u0004")) {
    return refuse({ code: "zip" });
  }
  // Trakt's export is JSON; a CSV never starts with a bracket, so such a file never reaches the CSV parser.
  if (/^\uFEFF?\s*[[{]/.test(text)) return analyzeTraktFile(name, text, today);
  let records;
  try {
    records = parseCsv(text, MAX_IMPORT_ROWS + 2);
  } catch (error) {
    if (error instanceof CsvError) return refuse({ code: "damaged", values: { row: error.row } });
    throw error;
  }
  if (records.length === 0) return refuse({ code: "unknown" });
  const columns = new Map(records[0].cells.map((cell, i) => [cell.trim().toLowerCase(), i]));
  const has = (column: string) => columns.has(column);

  let source: ImportSource;
  let ratings: boolean;
  if (has("const") && (has("position") || has("your rating"))) {
    source = "imdb";
    ratings = !has("position");
  } else if (has("name") && has("year") && has("letterboxd uri")) {
    if (has("watched date") || has("review")) return refuse({ code: "letterboxdOther" });
    source = "letterboxd";
    ratings = has("rating");
  } else {
    return refuse({ code: "unknown" });
  }

  const data = records.slice(1);
  if (data.length === 0) return refuse({ code: "empty" });
  if (data.length > MAX_IMPORT_ROWS) return refuse({ code: "tooManyRows", values: { rows: data.length } });

  const lower = name.toLowerCase();
  const listDefault = lower.includes("watchlist") ? "watchlist" : lower.includes("watched") ? "watched" : undefined;
  const target: ImportTarget | undefined = ratings ? "ratings" : listDefault;
  const map = source === "imdb" ? mapImdbRow : mapLetterboxdRow;
  return {
    ok: true,
    name,
    source,
    label: `${source === "imdb" ? "IMDb" : "Letterboxd"} ${target ?? "list"}`,
    target,
    fixed: ratings,
    rows: data.map(({ row, cells }) => {
      const get = (column: string) => {
        const i = columns.get(column);
        return i === undefined ? "" : (cells[i] ?? "").trim();
      };
      return map(row, get, ratings, today);
    }),
    // U+FFFD: the file was not UTF-8 (re-saved by a spreadsheet); IMDb ids survive, accented names may not.
    ...(text.includes("�") && { warning: { code: "encoding" } as const }),
  };
}

// ---- Trakt (JSON) ----

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * One file of Trakt's data export: a JSON array whose entries are `{ movie | show: { title, year, ids }, ... }`.
 * The kind comes from the entries' own keys, never the file name: `rating` is a ratings file (fixed),
 * `last_watched_at`/`watched_at`/`plays` a watched or history file, `listed_at` a watchlist (or a custom list,
 * which looks the same: "Import as" stays open for both). Rows are numbered like a CSV's, the first entry
 * being row 2.
 */
function analyzeTraktFile(name: string, raw: string, today: string): ImportFile {
  const refuse = (error: ImportRefusal): ImportFile => ({ ok: false, name, error });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    return refuse({ code: "damagedJson" });
  }
  if (!Array.isArray(parsed)) return refuse({ code: "unknown" });
  if (parsed.length === 0) return refuse({ code: "empty" });
  const entries = parsed.filter(isObject);
  if (!entries.some((e) => isObject(e.movie) || isObject(e.show))) return refuse({ code: "unknown" });
  // Its own code: a JSON file cannot reasonably be split, so the message does not say to.
  if (parsed.length > MAX_IMPORT_ROWS) return refuse({ code: "tooManyEntries", values: { rows: parsed.length } });

  const any = (...keys: string[]) => entries.some((e) => keys.some((key) => key in e));
  const ratings = any("rating");
  const target: ImportTarget | undefined = ratings
    ? "ratings"
    : any("last_watched_at", "watched_at", "plays")
      ? "watched"
      : any("listed_at")
        ? "watchlist"
        : undefined;
  return {
    ok: true,
    name,
    source: "trakt",
    label: `Trakt ${target ?? "list"}`,
    target,
    fixed: ratings,
    rows: parsed.map((entry, i) => mapTraktEntry(i + 2, entry, ratings, today)),
  };
}

function mapTraktEntry(row: number, entry: unknown, ratings: boolean, today: string): FileRow {
  const blank = { row, title: "", year: "", imdbId: "" };
  if (!isObject(entry)) return { ...blank, skip: "unreadable" };
  // An episode or season entry also carries its `show`: it must never count as the series itself.
  const show = isObject(entry.show) ? entry.show : undefined;
  const item = isObject(entry.movie) ? entry.movie : show;
  const ids = item && isObject(item.ids) ? item.ids : {};
  const year = item && validYear(item.year) ? item.year : undefined;
  const imdb = str(ids.imdb);
  const base = { row, title: str(item?.title), year: year === undefined ? "" : String(year), imdbId: IMDB_ID.test(imdb) ? imdb : "" };
  if ("episode" in entry || entry.type === "episode") return { ...base, skip: "episode" };
  if ("season" in entry || entry.type === "season") return { ...base, skip: "notTitle" };
  if (!item) return { ...base, skip: "unreadable" };
  const rating = ratings && typeof entry.rating === "number" && /^(10|[1-9])$/.test(String(entry.rating)) ? entry.rating : undefined;
  if (ratings && rating === undefined) return { ...base, skip: "unreadable" };
  const date = fileDay(str(entry.rated_at ?? entry.last_watched_at ?? entry.watched_at ?? entry.listed_at).slice(0, 10), today);
  const rest = { ...(rating !== undefined && { rating }), ...(date && { date }) };
  if (base.imdbId) return { ...base, send: { row, imdbId: base.imdbId, ...(item === show && { tv: true }), ...rest } };
  if (validTmdbId(ids.tmdb)) return { ...base, send: { row, tmdbId: ids.tmdb, mediaType: item === show ? "tv" : "movie", ...rest } };
  // No id at all: a movie can still be matched by name and year, like a Letterboxd row; a series cannot.
  if (item === show) return { ...base, skip: "noId" };
  if (!base.title || base.title.length > NAME_MAX) return { ...base, skip: "unreadable" };
  return { ...base, send: { row, name: base.title, ...(year !== undefined && { year }), ...rest } };
}

const validYear = (year: unknown): year is number => typeof year === "number" && Number.isInteger(year) && year >= 1870 && year <= 2100;

/** Checks the size before reading: a file past the cap is never loaded into memory. */
export async function readImportFile(file: File, today: string): Promise<ImportFile> {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return { ok: false, name: file.name, error: { code: "tooBig" } };
  }
  return analyzeImportFile(file.name, await file.text(), today);
}

type Get = (column: string) => string;

const TV_TYPES = new Set(["tvseries", "tvminiseries"]);
const NOT_TITLES = new Set(["videogame", "podcastseries", "podcastepisode", "musicvideo"]);

function mapImdbRow(row: number, get: Get, ratings: boolean, today: string): FileRow {
  const imdbId = get("const");
  const base = { row, title: get("title"), year: get("year"), imdbId };
  if (!IMDB_ID.test(imdbId)) return { ...base, skip: "unreadable" };
  // New exports say "TV Series", old ones "tvSeries": both become "tvseries".
  const type = get("title type").toLowerCase().replace(/[^a-z]/g, "");
  if (type === "tvepisode") return { ...base, skip: "episode" };
  if (NOT_TITLES.has(type)) return { ...base, skip: "notTitle" };
  const rating = ratings ? imdbRating(get("your rating")) : undefined;
  if (ratings && rating === undefined) return { ...base, skip: "unreadable" };
  const date = fileDay(get(ratings ? "date rated" : "created"), today);
  return {
    ...base,
    send: { row, imdbId, ...(TV_TYPES.has(type) && { tv: true }), ...(rating !== undefined && { rating }), ...(date && { date }) },
  };
}

function mapLetterboxdRow(row: number, get: Get, ratings: boolean, today: string): FileRow {
  const name = get("name");
  const rawYear = get("year");
  const base = { row, title: name, year: rawYear, imdbId: "" };
  if (!name || name.length > NAME_MAX) return { ...base, skip: "unreadable" };
  const year = rawYear ? Number(rawYear) : undefined;
  if (year !== undefined && !(/^\d{4}$/.test(rawYear) && year >= 1870 && year <= 2100)) return { ...base, skip: "unreadable" };
  const rating = ratings ? letterboxdRating(get("rating")) : undefined;
  if (ratings && rating === undefined) return { ...base, skip: "unreadable" };
  const date = fileDay(get("date"), today);
  return {
    ...base,
    send: { row, name, ...(year !== undefined && { year }), ...(rating !== undefined && { rating }), ...(date && { date }) },
  };
}

function imdbRating(raw: string): number | undefined {
  return /^(10|[1-9])$/.test(raw) ? Number(raw) : undefined;
}

/** Letterboxd rates 0.5-5 in halves; doubled that is exactly 1-10. Anything else is unreadable. */
export function letterboxdRating(raw: string): number | undefined {
  if (!/^\d(\.\d+)?$/.test(raw)) return undefined;
  const doubled = Number(raw) * 2;
  return Number.isInteger(doubled) && doubled >= 1 && doubled <= 10 ? doubled : undefined;
}

/** A file's `YYYY-MM-DD` when it is a real day from 1990 to today; else undefined (the import time is used). */
export function fileDay(raw: string, today: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw < DATE_FLOOR || raw > today) return undefined;
  const date = new Date(`${raw}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(raw) ? raw : undefined;
}

/** The stored moment for a row: 12:00 UTC of its file day (so the calendar day survives any time zone), else now. */
export function importedAt(day: string | undefined, now: Date): Date {
  if (!day || !fileDay(day, todayIso(now))) return now;
  const noon = new Date(`${day}T12:00:00.000Z`);
  return noon < now ? noon : now;
}

// ---- Batching (browser) ----

export type ImportBatch = { file: number; target: ImportTarget; rows: ImportRow[] };
const ORDER: ImportTarget[] = ["ratings", "watched", "watchlist"];

const identity = (row: ImportRow) =>
  "imdbId" in row
    ? `imdb:${row.imdbId}`
    : "tmdbId" in row
      ? `tmdb:${row.mediaType}:${row.tmdbId}`
      : `letterboxd:${normalizeTitle(row.name)}|${row.year ?? ""}`;

/**
 * The batches to send, ratings files first, then watched, then watchlist (the result does not depend on the
 * order; it only makes progress readable). A watched row whose title is also in a ratings file of the same
 * import is not sent (the rating marks it watched): `covered` maps it ("<file index>:<row>") to that ratings
 * row, whose outcome the report gives it.
 */
export function importBatches(
  files: { target: ImportTarget; rows: FileRow[] }[],
): { batches: ImportBatch[]; covered: Map<string, string> } {
  const rated = new Map<string, string>();
  files.forEach((f, file) => {
    if (f.target !== "ratings") return;
    for (const r of f.rows) if (r.send && !rated.has(identity(r.send))) rated.set(identity(r.send), `${file}:${r.row}`);
  });
  const covered = new Map<string, string>();
  const batches: ImportBatch[] = [];
  for (const target of ORDER) {
    files.forEach((f, file) => {
      if (f.target !== target) return;
      const rows: ImportRow[] = [];
      for (const r of f.rows) {
        if (!r.send) continue;
        const by = target === "watched" ? rated.get(identity(r.send)) : undefined;
        if (by) covered.set(`${file}:${r.row}`, by);
        else rows.push(r.send);
      }
      for (let i = 0; i < rows.length; i += IMPORT_BATCH) batches.push({ file, target, rows: rows.slice(i, i + IMPORT_BATCH) });
    });
  }
  return { batches, covered };
}

// ---- Matching (server) ----

// Unicode classes need the `u` flag, which TypeScript refuses in a literal under this tsconfig's ES5 target.
const MARKS = new RegExp("\\p{M}", "gu");
const NOT_WORD = new RegExp("[^\\p{L}\\p{N}]+", "gu");

/** NFKD, combining marks dropped, lower-case, & -> and, every run of other characters -> one space. */
export function normalizeTitle(title: string): string {
  return title.normalize("NFKD").replace(MARKS, "").toLowerCase().replace(/&/g, " and ").replace(NOT_WORD, " ").trim();
}

export type FindResult = { movies: ImportCandidate[]; tv: ImportCandidate[]; episode: boolean };

const titled = (list: ImportCandidate[]) => list.filter((c) => c.title || c.originalTitle);
const byVotes = (list: ImportCandidate[]) => [...list].sort((a, b) => b.voteCount - a.voteCount);

/** IMDb ids match exactly: movie or series as TMDB has it (both: the TV hint decides, else the movie). */
export function pickFindResult(
  found: FindResult,
  tv?: boolean,
): { status: "matched"; candidate: ImportCandidate } | { status: "episode" | "notFound" } {
  const movies = titled(found.movies);
  const shows = titled(found.tv);
  const pool = movies.length && shows.length ? (tv ? shows : movies) : movies.length ? movies : shows;
  if (pool.length) return { status: "matched", candidate: byVotes(pool)[0] };
  return { status: found.episode ? "episode" : "notFound" };
}

/**
 * Letterboxd rows match conservatively: the exact normalised title or original title, the year within 1 of
 * the file's (a festival year against a release year), and one candidate, or one with 10x the runner-up's
 * votes. Never a near miss, never "the only result".
 * ponytail: the 10x rule picks the famous film when an obscure one shares its name and year, so someone who
 * logged the obscure one gets a wrong match; the upgrade is to report both candidates and let the user choose.
 */
export function pickMovieMatch(
  name: string,
  candidates: ImportCandidate[],
  year?: number,
): { status: "matched"; candidate: ImportCandidate } | { status: "ambiguous" } | { status: "none" } {
  const wanted = normalizeTitle(name);
  const exact = titled(candidates).filter(
    (c) =>
      (normalizeTitle(c.title) === wanted || normalizeTitle(c.originalTitle) === wanted) &&
      (year === undefined || (c.year !== null && Math.abs(c.year - year) <= 1)),
  );
  if (exact.length === 0) return { status: "none" };
  const [top, next] = byVotes(exact);
  if (!next || top.voteCount >= DOMINANCE * Math.max(next.voteCount, 1)) return { status: "matched", candidate: top };
  return { status: "ambiguous" };
}

// ---- The write plan (server) ----

/** A row matched to a TMDB title; title and poster come from TMDB, never from the file. */
export type MatchedRow = LibraryMedia & { row: number; rating?: number; at: Date };

type Dated = LibraryMedia & { updatedAt: Date };
type Key = { mediaType: MediaType; tmdbId: number };

export type ImportPlan = {
  ratings: (Dated & { value: number })[];
  watched: Dated[];
  watchlist: Dated[];
  /** Watchlist rows to delete before they are re-created as Watched with the file's date. */
  upgrades: Key[];
  results: ImportResult[];
};

/**
 * Add-only merge: never deletes, never changes a rating, never moves Watched back to Watchlist; watched beats
 * watchlist, so the final library does not depend on file order. Every imported rating also marks its title
 * watched, also when the rating itself is kept. A later row of the batch for the same title is "already".
 * `ratings` and `statuses` hold what is stored, keyed "<mediaType>:<tmdbId>".
 */
export function planImport(
  target: ImportTarget,
  matched: MatchedRow[],
  ratings: Map<string, number>,
  statuses: Map<string, WatchStateValue>,
): ImportPlan {
  const plan: ImportPlan = { ratings: [], watched: [], watchlist: [], upgrades: [], results: [] };
  const seen = new Set<string>();
  const markWatched = (key: string, media: Dated) => {
    const state = statuses.get(key);
    if (state === "watched") return false;
    if (state === "watchlist") plan.upgrades.push({ mediaType: media.mediaType, tmdbId: media.tmdbId });
    plan.watched.push(media);
    return true;
  };
  for (const { row, rating, at, ...media } of matched) {
    const key = `${media.mediaType}:${media.tmdbId}`;
    if (seen.has(key)) {
      plan.results.push({ row, status: "already" });
      continue;
    }
    seen.add(key);
    const dated = { ...media, updatedAt: at };
    if (target === "ratings") {
      const yours = ratings.get(key);
      if (yours === undefined) plan.ratings.push({ ...dated, value: rating! });
      markWatched(key, dated);
      plan.results.push(
        yours === undefined ? { row, status: "added" } : yours === rating ? { row, status: "already" } : { row, status: "kept", yours },
      );
    } else if (target === "watched") {
      plan.results.push({ row, status: markWatched(key, dated) ? "added" : "already" });
    } else if (statuses.has(key)) {
      plan.results.push({ row, status: "already" });
    } else {
      plan.watchlist.push(dated);
      plan.results.push({ row, status: "added" });
    }
  }
  return plan;
}
