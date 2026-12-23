// Import and export, signed in: /api/export, the account page's "Your data", /import with the real file input and
// HeroUI Select, the report and its CSV, the imported rows in the library tabs, a second run (all already there)
// and the "Download your data" file. Removes the fixture titles through Prisma before and after (dev branch only:
// the guard refuses anything but your-library-dev). 2 exports and 7 import batches a run, inside both throttles.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { seedAllowed } from '../seed-guard.mjs';

const FIXTURES = ['imdb-ratings.csv', 'ratings.csv', 'watchlist.csv'].map((name) =>
  fileURLToPath(new URL(`../fixtures/import/${name}`, import.meta.url)),
);
const TRAKT_FIXTURE = fileURLToPath(new URL('../fixtures/import/trakt-watchlist.json', import.meta.url));
// Heat, The Wire, Crouching Tiger, Spirited Away, Parasite: no other module uses these.
const KEYS = [['movie', 949], ['tv', 1438], ['movie', 146], ['movie', 129], ['movie', 496243]];

export default async function importExport({ page, base, test }) {
  process.loadEnvFile('.env');
  const guard = seedAllowed(process.env);
  if (!guard.ok) throw new Error(`refusing to touch the database: ${guard.reason}`);
  // Never log the email.
  const session = await (await page.request.get(base + '/api/auth/session')).json();
  if (!session?.user?.email) throw new Error('no signed-in session');

  const db = new PrismaClient();
  const clean = async () => {
    const user = await db.user.findUnique({ where: { email: session.user.email }, select: { id: true } });
    if (!user) throw new Error('signed-in user not found in the database');
    const OR = KEYS.map(([mediaType, tmdbId]) => ({ mediaType, tmdbId }));
    await db.rating.deleteMany({ where: { userId: user.id, OR } });
    await db.watchStatus.deleteMany({ where: { userId: user.id, OR } });
  };

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
  };
  const tile = async (category) => Number(await page.locator(`[data-import-count="${category}"]`).getAttribute('data-value'));
  const counts = async () => {
    const out = {};
    for (const c of ['imported', 'already', 'kept', 'notFound', 'skipped', 'failed']) out[c] = await tile(c);
    return out;
  };
  const expectCounts = async (want) => {
    const got = await counts();
    for (const [k, v] of Object.entries(want)) if (got[k] !== v) throw new Error(`${k} ${got[k]}, want ${v} (${JSON.stringify(got)})`);
    return JSON.stringify(got);
  };
  // Every importRows POST (its body carries the rows); other actions on the page (the session lookup) don't.
  const importPosts = [];
  const onResponse = (r) => {
    const q = r.request();
    if (q.method() === 'POST' && q.headers()['next-action'] && (q.postData() ?? '').includes('"rows"')) importPosts.push(r.status());
  };
  page.on('response', onResponse);
  const runImport = async () => {
    importPosts.length = 0;
    await page.getByRole('button', { name: 'Import 7 titles', exact: true }).click();
    await page.getByText('Import finished', { exact: true }).waitFor({ timeout: 90000 });
    if (importPosts.length !== 3 || importPosts.some((s) => s !== 200)) throw new Error(`import POSTs: ${JSON.stringify(importPosts)}`);
  };

  try {
    await clean();

    await test('export: GET /api/export is a private, uncacheable JSON attachment, version 1', async () => {
      const res = await page.request.get(base + '/api/export');
      const h = res.headers();
      if (res.status() !== 200) throw new Error(`status ${res.status()}`);
      if (!/^application\/json/.test(h['content-type'] || '')) throw new Error(`Content-Type ${h['content-type']}`);
      const name = /filename="watch-wave-(\d{4}-\d{2}-\d{2})\.json"/.exec(h['content-disposition'] || '')?.[1];
      if (!name || !/^attachment;/.test(h['content-disposition'])) throw new Error(`Content-Disposition ${h['content-disposition']}`);
      if (h['cache-control'] !== 'private, no-store') throw new Error(`Cache-Control ${h['cache-control']}`);
      if (h['x-content-type-options'] !== 'nosniff') throw new Error(`X-Content-Type-Options ${h['x-content-type-options']}`);
      const file = await res.json();
      if (file.format !== 'watch-wave-library' || file.version !== 1) throw new Error(`format ${file.format} v${file.version}`);
      for (const k of ['account', 'ratings', 'watchlist', 'watched', 'favorites', 'lists', 'notes', 'following', 'episodes', 'recentlyViewed']) {
        if (!(k in file)) throw new Error(`no ${k} section`);
      }
      return `200 watch-wave-${name}.json, private, no-store`;
    });

    await test('import: the account page links to /import without a full page load', async () => {
      await open('/profiles');
      const section = page.getByRole('region', { name: 'Your data' });
      await section.getByRole('button', { name: 'Download your data' }).waitFor({ timeout: 15000 });
      await page.evaluate(() => { window.__marker = 'alive'; });
      await section.getByRole('link', { name: 'Import from IMDb, Letterboxd or Trakt' }).click();
      await page.getByRole('heading', { level: 1, name: 'Import your library' }).waitFor({ timeout: 15000 });
      if (new URL(page.url()).pathname !== '/import') throw new Error(`at ${page.url()}`);
      if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('full page load');
      return 'client navigation to /import';
    });

    await test('import: three files show their kinds, counts and Import as: Watchlist', async () => {
      await page.getByLabel('Choose CSV or JSON files').setInputFiles(FIXTURES);
      // By the exact file name: "ratings.csv" is also inside "imdb-ratings.csv".
      const item = (name) => page.locator('li').filter({ has: page.getByText(name, { exact: true }) });
      const want = {
        'imdb-ratings.csv': ['IMDb ratings', '3 titles · 1 TV episode skipped · 1 row couldn\'t be read'],
        'ratings.csv': ['Letterboxd ratings', '2 titles'],
        'watchlist.csv': ['Letterboxd watchlist', '2 titles'],
      };
      for (const [name, texts] of Object.entries(want)) {
        for (const text of texts) await item(name).getByText(text, { exact: true }).waitFor({ timeout: 10000 });
      }
      await item('watchlist.csv').getByText('Import as', { exact: true }).waitFor();
      // The Select's trigger shows the default; its hidden native <option>s are not buttons.
      await item('watchlist.csv').getByRole('button', { name: /Watchlist/ }).waitFor();
      return 'IMDb ratings, Letterboxd ratings, Letterboxd watchlist (Import as: Watchlist)';
    });

    await test('import: imports 5, finds 2 missing and skips 2, in 3 batches', async () => {
      await runImport();
      // Focus moves in an effect after the report renders, so wait for it rather than read it once.
      await page
        .waitForFunction(() => document.activeElement?.id === 'import-summary', null, { timeout: 5000 })
        .catch(() => { throw new Error('focus is not on the summary'); });
      const got = await expectCounts({ imported: 5, already: 0, kept: 0, notFound: 2, skipped: 2, failed: 0 });
      const table = page.getByRole('grid', { name: 'Titles not imported' });
      for (const reason of ['Not on TMDB', 'No match on TMDB', 'TV episode', 'Row couldn\'t be read']) {
        await table.getByText(reason, { exact: true }).waitFor({ timeout: 5000 });
      }
      return got;
    });

    await test('import: the not-imported CSV has the BOM, the header and RFC 4180 quoting', async () => {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 15000 }),
        page.getByRole('button', { name: 'Download the full list (CSV)' }).click(),
      ]);
      const name = download.suggestedFilename();
      if (!/^watch-wave-not-imported-\d{4}-\d{2}-\d{2}\.csv$/.test(name)) throw new Error(`file name ${name}`);
      const text = readFileSync(await download.path(), 'utf8');
      if (!text.startsWith('\uFEFFFile,Row,Title,Year,IMDb ID,Reason\r\n')) throw new Error(`starts ${JSON.stringify(text.slice(0, 60))}`);
      if (!text.includes('ratings.csv,3,"""Nonexistent"" Film, Part 2",2003,,No match on TMDB\r\n')) throw new Error('no quoted Nonexistent row');
      return `${name}: ${text.trim().split('\r\n').length - 1} rows`;
    });

    await test('import: Rated shows Heat at 8; Watched has the rated titles; Watchlist has the list', async () => {
      await open('/watchlist?tab=rated');
      await page.getByLabel('Your rating: 8 out of 10').first().waitFor({ timeout: 20000 });
      const rated8 = await page.evaluate(() => {
        let el = document.querySelector('[aria-label="Your rating: 8 out of 10"]');
        while (el && !el.querySelector('a[aria-label]')) el = el.parentElement;
        return el?.querySelector('a[aria-label]')?.getAttribute('aria-label');
      });
      if (rated8 !== 'Heat') throw new Error(`the 8 is on "${rated8}"`);
      const has = async (path, hrefs) => {
        await open(path);
        for (const href of hrefs) await page.locator(`a[href="${href}"]`).first().waitFor({ timeout: 20000 });
      };
      await has('/watchlist?tab=watched', ['/movies/949', '/series/1438', '/movies/146']);
      await has('/watchlist', ['/movies/129', '/movies/496243']);
      return 'Heat rated 8; Heat, The Wire, Crouching Tiger watched; Spirited Away, Parasite on the watchlist';
    });

    await test('import: the same files again add nothing (Already 5)', async () => {
      await open('/import');
      await page.getByLabel('Choose CSV or JSON files').setInputFiles(FIXTURES);
      await runImport();
      return expectCounts({ imported: 0, already: 5, kept: 0, notFound: 2, skipped: 2, failed: 0 });
    });

    // Unrun when written (the Trakt stream could not run the harness). It writes nothing: both titles are already
    // in the library from the steps above (Spirited Away on the watchlist, The Wire watched), so no key is added
    // to KEYS. One more import batch (7 a run).
    await test('import: a Trakt JSON file is read by TMDB id and IMDb id; both titles are already there', async () => {
      await open('/import');
      await page.getByLabel('Choose CSV or JSON files').setInputFiles(TRAKT_FIXTURE);
      const item = page.locator('li').filter({ has: page.getByText('trakt-watchlist.json', { exact: true }) });
      for (const text of ['Trakt watchlist', '2 titles · 1 series without an ID skipped']) {
        await item.getByText(text, { exact: true }).waitFor({ timeout: 10000 });
      }
      importPosts.length = 0;
      await page.getByRole('button', { name: 'Import 2 titles', exact: true }).click();
      await page.getByText('Import finished', { exact: true }).waitFor({ timeout: 90000 });
      if (importPosts.length !== 1 || importPosts[0] !== 200) throw new Error(`import POSTs: ${JSON.stringify(importPosts)}`);
      const got = await expectCounts({ imported: 0, already: 2, kept: 0, notFound: 0, skipped: 1, failed: 0 });
      await page.getByRole('grid', { name: 'Titles not imported' }).getByText('Series without an IMDb or TMDB ID', { exact: true }).waitFor({ timeout: 5000 });
      return got;
    });

    await test('export: "Download your data" saves watch-wave-<date>.json with the file\'s dates', async () => {
      await open('/profiles');
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        page.getByRole('region', { name: 'Your data' }).getByRole('button', { name: 'Download your data' }).click(),
      ]);
      const name = download.suggestedFilename();
      if (!/^watch-wave-\d{4}-\d{2}-\d{2}\.json$/.test(name)) throw new Error(`file name ${name}`);
      const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
      const heat = file.ratings.find((r) => r.mediaType === 'movie' && r.tmdbId === 949);
      if (heat?.rating !== 8 || heat.ratedAt !== '2019-05-01T12:00:00.000Z') throw new Error(`Heat: ${JSON.stringify(heat)}`);
      if (!file.watchlist.some((w) => w.tmdbId === 129 && w.addedAt === '2024-01-02T12:00:00.000Z')) throw new Error('no Spirited Away dated 2024-01-02');
      return `${name}: Heat 8 rated 2019-05-01T12:00Z`;
    });
  } finally {
    page.off('response', onResponse);
    try {
      await clean();
    } finally {
      await db.$disconnect();
    }
  }
}
