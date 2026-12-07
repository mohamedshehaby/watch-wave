// Search, type and sort on /watchlist, /favorites and /lists/[id]. Seeds its own rows through Prisma (dev branch
// only, like home.mjs) and removes them in `finally`. Stored titles carry MARK, so a search for it sees only them.
import { PrismaClient } from '@prisma/client';
import { seedAllowed } from '../seed-guard.mjs';

const MARK = 'e2e-find';
const LIST = 'e2e find in list';
// Oldest first. The lower-case "breaking" sorts last by bytes and first by A to Z; only one title has a "%".
const TITLES = [
  { mediaType: 'movie', tmdbId: 550, title: `${MARK} Fight Club`, value: 6 },
  { mediaType: 'tv', tmdbId: 1396, title: `${MARK} breaking bad`, value: 9 },
  { mediaType: 'movie', tmdbId: 27205, title: `${MARK} Inception 100%`, value: 3 },
];
const [FIGHT, BREAKING, INCEPTION] = ['/movies/550', '/series/1396', '/movies/27205'];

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
    const clean = async () => {
      const mine = { userId, OR: TITLES.map(({ mediaType, tmdbId }) => ({ mediaType, tmdbId })) };
      await db.watchStatus.deleteMany({ where: mine });
      await db.rating.deleteMany({ where: mine });
      await db.favorite.deleteMany({ where: mine });
      await db.customList.deleteMany({ where: { userId, nameKey: LIST } });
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
    const toolbar = () => page.locator('[data-library-toolbar]');
    const box = () => toolbar().getByRole('searchbox', { name: 'Search titles', exact: true });
    const status = (text) => toolbar().getByText(text, { exact: true }).waitFor({ timeout: 15000 });
    const at = (url) => page.waitForURL((u) => u.pathname + u.search === url, { timeout: 15000 });
    /** Waits until the grid's seeded cards are exactly `hrefs`, in that order. */
    const cards = (hrefs) =>
      page.waitForFunction(
        ([want, all]) => {
          const got = [...document.querySelectorAll('a[aria-label][href]')].map((a) => a.getAttribute('href')).filter((h) => all.includes(h));
          return JSON.stringify(got) === JSON.stringify(want);
        },
        [hrefs, [FIGHT, BREAKING, INCEPTION]],
        { timeout: 20000 },
      );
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
        return 'case-insensitive search, A to Z ignores case, type, clear and reset';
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
    } finally {
      await clean();
    }
  } finally {
    await db.$disconnect();
  }
}
