// Search, type and sort on /watchlist, /favorites and /lists/[id]. Seeds its own rows through Prisma (dev branch
// only, like home.mjs) and removes them in `finally`. Stored titles carry MARK, so a search for it sees only them.
// The last two tests cover finding a title in either language: a row stores one title, TitleName holds TMDB's
// per language. TitleName is global and the library grids fill it after each response, so the names seeded
// here are exactly the titles the page shows (whoever writes first, the value is the same).
import { PrismaClient } from '@prisma/client';
import { seedAllowed } from '../seed-guard.mjs';

const MARK = 'e2e-find';
const LIST = 'e2e find in list';
// Oldest first; only one title has a "%". The lower-case "breaking" sorts last by bytes and first by A to Z, but
// only until a grid has shown these titles: from then on they order by TMDB's names (TitleName), which start
// with capitals. So the collation is checked with ARABIC_ROW below.
const TITLES = [
  { mediaType: 'movie', tmdbId: 550, title: `${MARK} Fight Club`, value: 6 },
  { mediaType: 'tv', tmdbId: 1396, title: `${MARK} breaking bad`, value: 9 },
  { mediaType: 'movie', tmdbId: 27205, title: `${MARK} Inception 100%`, value: 3 },
];
const [FIGHT, BREAKING, INCEPTION] = ['/movies/550', '/series/1396', '/movies/27205'];
// Stored in Arabic, as a row saved from /ar is. By stored titles it sorts last; by its English name, "Æon Flux",
// first, and only under the ICU collation (by bytes "Æ" comes after every ASCII letter), whether the other three
// order by their names or still by their stored titles.
const ARABIC_NAME = 'إيون فلوكس';
const ARABIC_ROW = { mediaType: 'movie', tmdbId: 8202, title: `${MARK} ${ARABIC_NAME}` };
const AEON = '/movies/8202';
const SEEDED = [FIGHT, BREAKING, INCEPTION];
const ARABIC_SCRIPT = /[\u0600-\u06FF]/;

export default async function libraryFind({ page, base, test }) {
  process.loadEnvFile('.env');
  const guard = seedAllowed(process.env);
  if (!guard.ok) throw new Error(`refusing to seed: ${guard.reason}`);
  // Never log the email.
  const email = (await (await page.request.get(base + '/api/auth/session')).json())?.user?.email;
  if (!email) throw new Error('no signed-in session');

  const db = new PrismaClient();
  try {
    const user = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw new Error('signed-in user not found in the database');
    const userId = user.id;
    const keys = [...TITLES, ARABIC_ROW].map(({ mediaType, tmdbId }) => ({ mediaType, tmdbId }));
    const clean = async () => {
      const mine = { userId, OR: keys };
      await db.watchStatus.deleteMany({ where: mine });
      await db.rating.deleteMany({ where: mine });
      await db.favorite.deleteMany({ where: mine });
      await db.titleNote.deleteMany({ where: mine });
      await db.customList.deleteMany({ where: { userId, nameKey: LIST } });
      // Global rows, but only these four titles' names: the app stores them again the next time they are shown.
      await db.titleName.deleteMany({ where: { OR: keys } });
    };
    /** Stores one TMDB name as the app does after a library page shows that title: one statement, so the two cannot collide. */
    const name = ({ mediaType, tmdbId }, locale, title) =>
      db.$executeRaw`
        INSERT INTO "TitleName" ("mediaType", "tmdbId", "locale", "title", "updatedAt")
        VALUES (${mediaType}, ${tmdbId}::int, ${locale}, ${title}, CURRENT_TIMESTAMP)
        ON CONFLICT ("mediaType", "tmdbId", "locale") DO UPDATE SET "title" = EXCLUDED."title"`;

    // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
    const open = async (path) => {
      let res = await page.goto(base + path, { waitUntil: 'load' });
      if (res.status() === 500) {
        await page.waitForTimeout(3000);
        res = await page.goto(base + path, { waitUntil: 'load' });
      }
      if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
    };
    const toolbar = () => page.locator('[data-library-toolbar]');
    const box = () => toolbar().getByRole('searchbox', { name: 'Search titles', exact: true });
    const status = (text) => toolbar().getByText(text, { exact: true }).waitFor({ timeout: 15000 });
    const at = (url) => page.waitForURL((u) => u.pathname + u.search === url, { timeout: 15000 });
    /** Waits until the grid's seeded cards (those among `all`) are exactly `hrefs`, in that order. */
    const cards = (hrefs, all = SEEDED) =>
      page.waitForFunction(
        ([want, all]) => {
          const got = [...document.querySelectorAll('a[aria-label][href]')].map((a) => a.getAttribute('href')).filter((h) => all.includes(h));
          return JSON.stringify(got) === JSON.stringify(want);
        },
        [hrefs, all],
        { timeout: 20000 },
      );
    /** The title a card shows: TMDB's, in the page's language. */
    const shown = (href) => page.locator(`a[aria-label][href="${href}"]`).first().getAttribute('aria-label');
    const choose = async (filter, option) => {
      await toolbar().locator(`[data-filter="${filter}"] button`).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    };

    try {
      await clean();
      const day = (i) => new Date(Date.UTC(2020, 0, 1 + i, 12));
      for (const [i, { value, ...t }] of TITLES.entries()) {
        await db.watchStatus.create({ data: { userId, ...t, status: 'WATCHLIST', updatedAt: day(i) } });
        await db.rating.create({ data: { userId, ...t, value, updatedAt: day(i) } });
        await db.favorite.create({ data: { userId, ...t, createdAt: day(i) } });
      }
      const list = await db.customList.create({
        data: { userId, name: LIST, nameKey: LIST, items: { create: TITLES.map(({ value: _, ...t }, i) => ({ ...t, addedAt: day(i) })) } },
        select: { id: true },
      });

      await test('library-find: /watchlist searches on Enter, then filters, sorts and resets', async () => {
        await open('/watchlist');
        await box().fill(`  ${MARK.toUpperCase()} `);
        await page.waitForTimeout(500);
        if (new URL(page.url()).search) throw new Error('typing alone changed the URL');
        await box().press('Enter');
        await at('/watchlist?q=E2E-FIND');
        await status('3 titles match.');
        await cards([INCEPTION, BREAKING, FIGHT]);
        if (!(await box().evaluate((el) => el === document.activeElement))) throw new Error('the search box lost focus');
        await choose('sort', 'Title A to Z');
        await at('/watchlist?q=E2E-FIND&sort=title');
        await cards([BREAKING, FIGHT, INCEPTION]);
        await choose('type', 'Movies');
        await at('/watchlist?q=E2E-FIND&type=movie&sort=title');
        await status('2 titles match.');
        await cards([FIGHT, INCEPTION]);
        await toolbar().getByRole('button', { name: 'Clear search', exact: true }).click();
        await at('/watchlist?type=movie&sort=title');
        await toolbar().getByRole('link', { name: 'Reset filters', exact: true }).click();
        await at('/watchlist');
        return 'case-insensitive search, A to Z, type, clear and reset';
      });

      await test('library-find: %, _ and \\ are literal; zero matches offers a reset', async () => {
        await open(`/watchlist?q=${encodeURIComponent('100%')}`);
        await cards([INCEPTION]);
        for (const q of ['e2e_find', 'e2e%find', '\\e2e']) {
          await open(`/watchlist?q=${encodeURIComponent(q)}`);
          await status('No titles match.');
        }
        await toolbar().getByRole('link', { name: 'Reset filters', exact: true }).click();
        await at('/watchlist');
        return '100% finds one title; the wildcards find none';
      });

      await test('library-find: a page past the end keeps the search; switching tabs drops it', async () => {
        await open(`/watchlist?q=${MARK}&sort=oldest&page=9`);
        await at(`/watchlist?q=${MARK}&sort=oldest`);
        await cards([FIGHT, BREAKING, INCEPTION]);
        await page.getByRole('tab', { name: /^Rated\b/ }).click();
        await at('/watchlist?tab=rated');
        return 'redirected with q and sort; Rated opens bare';
      });

      await test('library-find: the Rated tab sorts by rating both ways', async () => {
        await open(`/watchlist?tab=rated&q=${MARK}`);
        await choose('sort', 'Highest rated');
        await at(`/watchlist?tab=rated&q=${MARK}&sort=rating`);
        await cards([BREAKING, FIGHT, INCEPTION]);
        await choose('sort', 'Lowest rated');
        await at(`/watchlist?tab=rated&q=${MARK}&sort=rating-asc`);
        await cards([INCEPTION, FIGHT, BREAKING]);
        return '9, 6, 3 and 3, 6, 9';
      });

      await test('library-find: /favorites searches and sorts', async () => {
        await open(`/favorites?q=${MARK}&sort=title`);
        await status('3 titles match.');
        await cards([BREAKING, FIGHT, INCEPTION]);
        await open(`/favorites?q=${MARK}&type=tv`);
        await status('1 title matches.');
        await cards([BREAKING]);
        return 'A to Z, then series only';
      });

      await test('library-find: removing the last match in a list leaves the reset, not an error', async () => {
        await open(`/lists/${list.id}?q=breaking`);
        await cards([BREAKING]);
        await page.getByRole('button', { name: /^Remove .+ from this list$/ }).click();
        await status('No titles match.');
        await toolbar().getByRole('link', { name: 'Reset filters', exact: true }).click();
        await at(`/lists/${list.id}`);
        await cards([INCEPTION, FIGHT]);
        return 'No titles match., then the other two';
      });

      await test('library-find: the toolbar fits a 390px viewport', { width: 390, height: 844 }, async () => {
        await open(`/watchlist?tab=rated&q=${MARK}&sort=rating`);
        await status('3 titles match.');
        const sw = await page.evaluate(() => document.documentElement.scrollWidth);
        if (sw > 390) throw new Error(`scrollWidth ${sw} > 390`);
        return `scrollWidth ${sw}`;
      });

      await test('library-find: a title stored in English is found by its Arabic name on /ar', async () => {
        const ar = (href) => `/ar${href}`;
        const all = SEEDED.map(ar);
        const { value: _, ...fight } = TITLES[0];
        await db.titleNote.create({ data: { userId, ...fight, body: `${MARK} note` } });
        await open(`/ar/watchlist?q=${MARK}`);
        await cards([INCEPTION, BREAKING, FIGHT].map(ar), all);
        // The card shows TMDB's Arabic title; the row itself stores "e2e-find Fight Club".
        const arabic = await shown(ar(FIGHT));
        if (!ARABIC_SCRIPT.test(arabic ?? '')) throw new Error('TMDB has no Arabic title for movie 550 (live data)');
        await name(fight, 'ar', arabic);
        const q = encodeURIComponent(arabic);
        for (const path of ['/ar/watchlist', '/ar/watchlist?tab=rated', '/ar/favorites', `/ar/lists/${list.id}`]) {
          await open(`${path}${path.includes('?') ? '&' : '?'}q=${q}`);
          await cards([ar(FIGHT)], all);
        }
        // The same name finds it from an English page too, and finds its note (which stores the English title).
        await open(`/watchlist?q=${q}`);
        await cards([FIGHT]);
        await status('1 title matches.');
        await open(`/ar/notes?q=${q}`);
        const notes = page.locator(`main li a[href="${ar(FIGHT)}"]`);
        await notes.first().waitFor({ timeout: 15000 });
        if ((await notes.count()) !== 1 || (await page.locator('main li').count()) !== 1) throw new Error('expected exactly the one note');
        if ((await notes.first().textContent()) !== fight.title) throw new Error('the note does not show its stored title');
        return 'watchlist, rated, favorites, a list and notes on /ar, and the English watchlist';
      });

      await test('library-find: a title stored in Arabic is found by its English name, which also orders it', async () => {
        const all = [...SEEDED, AEON];
        await db.watchStatus.create({ data: { userId, ...ARABIC_ROW, status: 'WATCHLIST', updatedAt: new Date(Date.UTC(2020, 0, 9, 12)) } });
        // An Arabic search on the English page matches the stored Arabic title.
        await open(`/watchlist?q=${encodeURIComponent(ARABIC_NAME)}`);
        await cards([AEON], all);
        const english = await shown(AEON);
        if (!english?.startsWith('Æ')) throw new Error('TMDB no longer calls movie 8202 "Æon Flux" (live data)');
        await name(ARABIC_ROW, 'en', english);
        await open(`/watchlist?q=${encodeURIComponent(english)}`);
        await cards([AEON], all);
        await status('1 title matches.');
        // A to Z follows the page's language, in the ICU collation: "Æon Flux" leads. By stored titles the Arabic
        // one would be last, and so would "Æ" by bytes.
        await open(`/watchlist?q=${MARK}&sort=title`);
        await status('4 titles match.');
        await cards([AEON, BREAKING, FIGHT, INCEPTION], all);
        return `"${english}" finds the Arabic row and sorts it first`;
      });
    } finally {
      await clean();
    }
  } finally {
    await db.$disconnect();
  }
}
