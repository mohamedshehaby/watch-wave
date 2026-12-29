// Backfill of TitleName: TMDB's title, in every language the site has, for each movie and series that is in
// somebody's library (watchlist, watched, ratings, favorites, lists, notes). "Find in your library" matches
// and sorts by these names; rows saved before the table existed have none until this runs.
//
// A step of the release that adds the table, run by the owner: prisma migrate deploy, then this, then the
// deploy, then this once more for the rows saved in between. Before the deploy because, while the table is
// being filled, every new name moves its row under "Title A to Z" (an Arabic name sorts after every Latin
// stored title), so someone paging through a list in that order can be shown some rows twice and others
// not at all (CLAUDE.md, TitleName under Database).
//
// Usage, from the repo root (the env file supplies DATABASE_URL, TMDB_API_KEY and TMBD_BASE_URL):
//   NEON_BRANCH=your-library-dev node --env-file=.env scripts/backfill-title-names.mjs [--dry-run]
//   node --env-file=<production env file> scripts/backfill-title-names.mjs --production [--dry-run]
//
// It refuses to run unless the seed guard passes (the development branch) or --production is given, so a
// stray run can never write to production by accident. --dry-run only counts what is missing.
// Prisma's client also reads ./.env by itself, for every variable that is not already set: without
// --env-file the script uses the checkout's own .env. So what decides where it may run is the guard and
// --production, never which env file was named.
// Safe to stop and run again: it fetches only the names that are not stored yet, and writes are upserts.
// It prints counts and TMDB status codes only, never a URL, a title or anything from the environment.
import { PrismaClient, Prisma } from '@prisma/client';
import { seedAllowed } from './visual/seed-guard.mjs';

// The site's locales and their TMDB language: routing.locales and tmdbLanguage() in src/i18n.
const LANGUAGES = { en: 'en-US', ar: 'ar-SA' };
const CONCURRENCY = 4; // IMPORT_CONCURRENCY's reasoning: well under TMDB's ~50 requests a second
const CHUNK = 200; // names fetched, then written, at a time
const TITLE_MAX = 300;

const args = process.argv.slice(2);
const unknown = args.filter((a) => a !== '--production' && a !== '--dry-run');
if (unknown.length) {
  console.error('usage: backfill-title-names.mjs [--production] [--dry-run]');
  process.exit(1);
}
const dryRun = args.includes('--dry-run');
if (!args.includes('--production')) {
  const guard = seedAllowed(process.env);
  if (!guard.ok) {
    console.error(`refusing to run: ${guard.reason}. This is not the development branch; pass --production to run there on purpose.`);
    process.exit(1);
  }
}
const base = process.env.TMBD_BASE_URL?.replace(/\/$/, '');
const apiKey = process.env.TMDB_API_KEY;
if (!base || !apiKey || !process.env.DATABASE_URL) {
  console.error('DATABASE_URL, TMDB_API_KEY and TMBD_BASE_URL must be set (node --env-file=...)');
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** TMDB's title in one language: the title, null when TMDB has no such movie or series, or a thrown status. */
async function fetchTitle({ mediaType, tmdbId, locale }) {
  const url = `${base}/${mediaType === 'movie' ? 'movie' : 'tv'}/${tmdbId}?api_key=${encodeURIComponent(apiKey)}&language=${LANGUAGES[locale]}`;
  for (let attempt = 0; ; attempt++) {
    let status;
    try {
      const response = await fetch(url);
      if (response.ok) {
        const raw = await response.json();
        // saveTitleNames' cut. toWellFormed: the cut can halve an emoji, and one lone surrogate makes the driver
        // refuse the whole chunk's statement, on every run.
        return String((mediaType === 'movie' ? raw.title : raw.name) ?? '').trim().slice(0, TITLE_MAX).toWellFormed() || null;
      }
      status = response.status;
    } catch {
      status = 'network error'; // never the error itself: its message can carry the URL, and so the key
    }
    if (status === 404) return null;
    const retry = status === 429 || status === 'network error' || status >= 500;
    if (!retry || attempt === 2) throw new Error(`TMDB ${status}`);
    await sleep(2000 * (attempt + 1));
  }
}

/** `fn` over `items`, CONCURRENCY at a time; a throw becomes { error }. */
async function pool(items, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { value: await fn(items[i]) };
      } catch (error) {
        out[i] = { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return out;
}

const db = new PrismaClient();
let failed = 0;
try {
  // Every (title, language) some library row needs and TitleName does not have.
  const missing = await db.$queryRaw`
    SELECT k."mediaType", k."tmdbId", l."locale"
    FROM (
      SELECT "mediaType", "tmdbId" FROM "WatchStatus"
      UNION SELECT "mediaType", "tmdbId" FROM "Rating"
      UNION SELECT "mediaType", "tmdbId" FROM "Favorite"
      UNION SELECT "mediaType", "tmdbId" FROM "CustomListItem"
      UNION SELECT "mediaType", "tmdbId" FROM "TitleNote"
    ) k
    CROSS JOIN unnest(${Object.keys(LANGUAGES)}::text[]) AS l("locale")
    WHERE k."mediaType" IN ('movie', 'tv')
      AND NOT EXISTS (
        SELECT 1 FROM "TitleName" n
        WHERE n."mediaType" = k."mediaType" AND n."tmdbId" = k."tmdbId" AND n."locale" = l."locale")
    ORDER BY k."mediaType", k."tmdbId", l."locale"`;
  const titles = new Set(missing.map((m) => `${m.mediaType}:${m.tmdbId}`)).size;
  console.log(`${missing.length} names missing, for ${titles} titles`);

  if (!dryRun) {
    let saved = 0;
    let gone = 0;
    const statuses = new Map();
    for (let start = 0; start < missing.length; start += CHUNK) {
      const chunk = missing.slice(start, start + CHUNK);
      const fetched = await pool(chunk, fetchTitle);
      const names = [];
      fetched.forEach((result, i) => {
        if (result.error) {
          failed++;
          const what = result.error instanceof Error ? result.error.message : 'unknown error';
          statuses.set(what, (statuses.get(what) ?? 0) + 1);
        } else if (result.value === null) gone++;
        else names.push({ ...chunk[i], title: result.value });
      });
      if (names.length) {
        // The app's own statement (saveTitleNames in src/lib/titleNames.ts).
        const values = names.map((n) => Prisma.sql`(${n.mediaType}, ${n.tmdbId}::int, ${n.locale}, ${n.title}, CURRENT_TIMESTAMP)`);
        await db.$executeRaw`
          INSERT INTO "TitleName" ("mediaType", "tmdbId", "locale", "title", "updatedAt")
          VALUES ${Prisma.join(values)}
          ON CONFLICT ("mediaType", "tmdbId", "locale") DO UPDATE
          SET "title" = EXCLUDED."title", "updatedAt" = EXCLUDED."updatedAt"
          WHERE "TitleName"."title" IS DISTINCT FROM EXCLUDED."title"`;
        saved += names.length;
      }
      console.log(`${Math.min(start + CHUNK, missing.length)} of ${missing.length} done`);
    }
    console.log(`saved ${saved} names; ${gone} not on TMDB (or untitled); ${failed} failed`);
    for (const [what, count] of statuses) console.log(`  ${what}: ${count}`);
    if (failed) console.log('run it again to retry the failed ones');
  }
} catch (error) {
  // Name and code only: a database error's message can quote the statement.
  console.error(`backfill failed: ${error instanceof Error ? error.name : 'unknown error'}${error?.code ? ` ${error.code}` : ''}`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
if (failed) process.exitCode = 1;
