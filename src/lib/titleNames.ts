import { Prisma } from "@prisma/client";
import { after } from "next/server";
import { tmdbLanguage } from "@/i18n/format";
import { toLocale } from "@/i18n/href";
import { routing, type Locale } from "@/i18n/routing";
import db from "@/lib/db";
import { IMPORT_CONCURRENCY } from "@/lib/libraryImport";
import { TmdbError, tmdbFetch } from "@/lib/tmdb/client";
import { mapSettled } from "@/lib/tmdb/details";
import { withLookupSlot } from "@/lib/tmdb/lookupSlots";

/**
 * TMDB's title of a movie or series per language (table TitleName). A library row stores one title, in the
 * language of the page it was saved from; "Find in your library" (src/lib/queries/libraryRows.ts) also matches
 * and sorts by these, so a title is found in either language. Global and public: no user data.
 * Server only, and deliberately not "use server".
 */
export type TitleKey = { mediaType: string; tmdbId: number };
export type TitleName = TitleKey & { locale: Locale; title: string };

const TITLE_MAX = 300; // titleSchema's cut
const idOf = (name: TitleKey & { locale?: Locale }) => `${name.mediaType}:${name.tmdbId}:${name.locale ?? ""}`;
const byKey = (a: TitleName, b: TitleName) =>
  a.mediaType.localeCompare(b.mediaType) || a.tmdbId - b.tmdbId || a.locale.localeCompare(b.locale);

// Name and code only: a TmdbError's message is a URL, a database error's can quote the statement.
const describe = (error: unknown) =>
  error instanceof TmdbError
    ? `TMDB ${error.status}`
    : error instanceof Error
      ? `${error.name}${"code" in error && typeof error.code === "string" ? ` ${error.code}` : ""}`
      : "unknown error";

/** One statement for all of them. A name already stored with the same text is not rewritten. */
export async function saveTitleNames(names: TitleName[]): Promise<void> {
  // The last name per key wins: ON CONFLICT DO UPDATE refuses to touch one row twice in a statement.
  const unique = new Map<string, TitleName>();
  for (const name of names) {
    // toWellFormed: the cut can halve an emoji, and one lone surrogate makes the driver refuse the whole statement.
    const title = name.title.trim().slice(0, TITLE_MAX).toWellFormed();
    if (title && (name.mediaType === "movie" || name.mediaType === "tv")) unique.set(idOf(name), { ...name, title });
  }
  if (!unique.size) return;
  // Always in key order (the backfill script's order too): ON CONFLICT DO UPDATE locks every row it meets,
  // changed or not, so two statements naming the same titles in different orders could deadlock.
  const values = Array.from(unique.values())
    .sort(byKey)
    .map((n) => Prisma.sql`(${n.mediaType}, ${n.tmdbId}::int, ${n.locale}, ${n.title}, CURRENT_TIMESTAMP)`);
  await db.$executeRaw`
    INSERT INTO "TitleName" ("mediaType", "tmdbId", "locale", "title", "updatedAt")
    VALUES ${Prisma.join(values)}
    ON CONFLICT ("mediaType", "tmdbId", "locale") DO UPDATE
    SET "title" = EXCLUDED."title", "updatedAt" = EXCLUDED."updatedAt"
    WHERE "TitleName"."title" IS DISTINCT FROM EXCLUDED."title"`;
}

/**
 * TMDB's title in one language. The same request (URL and options) the detail page of that language makes
 * (`getMovieDetails`, `getTvShowDetails`), so the two share one entry in the 24h data cache.
 */
async function fetchTitle({ mediaType, tmdbId }: TitleKey, locale: Locale): Promise<string> {
  const movie = mediaType === "movie";
  const raw = await tmdbFetch<{ title?: string; name?: string }>(`/${movie ? "movie" : "tv"}/${tmdbId}`, {
    language: tmdbLanguage(locale),
  });
  return (movie ? raw.title : raw.name) ?? "";
}

/**
 * Stores `known` names, and for each of `keys` fetches every language `known` does not have. Never throws:
 * a failure is one console.warn (no title in it), and whatever was fetched is still saved.
 */
// ponytail: every name is fetched before the one save, so work the host cuts short (a function's time limit;
// an import batch is up to 100 requests) saves nothing. The library grids and scripts/backfill-title-names.mjs
// fill what is missing; save per chunk if cut-off batches ever show in the logs.
export async function storeTitleNames(keys: TitleKey[], known: TitleName[] = []): Promise<void> {
  try {
    const have = new Set(known.map(idOf));
    const wanted = new Map<string, TitleKey & { locale: Locale }>();
    for (const { mediaType, tmdbId } of keys) {
      for (const locale of routing.locales) {
        const name = { mediaType, tmdbId, locale };
        if (!have.has(idOf(name))) wanted.set(idOf(name), name);
      }
    }
    const errors: unknown[] = [];
    const fetched = await mapSettled(
      Array.from(wanted.values()),
      (name) =>
        // In a lookup slot: an import batch's names are fetched while the next batch looks its rows up.
        // Droppable: with the queue full the name is skipped (counted in the warning below), never queued.
        withLookupSlot(() => fetchTitle(name, name.locale), true).catch((error: unknown) => {
          errors.push(error);
          return "";
        }),
      () => "title name", // never used: the function above does not throw
      IMPORT_CONCURRENCY,
    );
    if (errors.length) console.warn(`title names: ${errors.length} of ${wanted.size} lookups failed (first: ${describe(errors[0])})`);
    await saveTitleNames([...known, ...fetched.map(({ item, value }) => ({ ...item, title: value }))]);
  } catch (error) {
    console.warn(`title names not saved (${describe(error)})`);
  }
}

/**
 * What a library grid calls with the details it just fetched: their titles are TMDB's in the page's language,
 * so browsing fills TitleName for existing rows with one statement and no extra TMDB request.
 *
 * `titleOrder`: the grid is one page of a list ordered by title (`sort=title`). Then nothing is stored: these
 * names are the keys that order sorts by (rawRows in src/lib/queries/libraryRows.ts), so storing them would move
 * exactly the rows just shown (an Arabic name sorts after every Latin snapshot), and the next page, read at the
 * same offset, would start that many rows late: rows nobody was shown. Every other order fills the table.
 */
export function rememberShownTitles(
  shown: { mediaType: string; id: number; title: string }[],
  locale: string,
  titleOrder = false,
): void {
  if (titleOrder) return;
  const safe = toLocale(locale);
  rememberTitleNames(
    [],
    shown.map(({ mediaType, id, title }) => ({ mediaType, tmdbId: id, locale: safe, title })),
  );
}

/**
 * Schedules storeTitleNames for after the response, so it cannot delay, fail or change the answer of the write
 * or page that calls it. `keys`: titles to look up in both languages (a library write, an import batch);
 * `known`: names the caller already holds (a grid's titles in the page's language, an import's English ones).
 */
export function rememberTitleNames(keys: TitleKey[], known: TitleName[] = []): void {
  if (!keys.length && !known.length) return;
  try {
    after(() => storeTitleNames(keys, known));
  } catch (error) {
    console.warn(`title names not scheduled (${describe(error)})`);
  }
}
