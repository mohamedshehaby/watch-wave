// /history for the seeded user. Selectors mirror src/features/history/HistoryDays.tsx: each day is a
// section[data-history-day="YYYY-MM-DD"] under an absolute date heading, each row an li[data-history-entry]
// ("movie:<id>", "tv:<id>" or "episodes:<showId>"); the year select sits in [data-filter="year"].
// Two halves. The first makes one entry through the real hero control and puts it back in a finally. The
// second proves the page's raw SQL on real rows: it seeds watched titles and episodes in March 2003 through
// Prisma (dev branch only: the guard below refuses anything but your-library-dev), for the e2e user only and
// only under the ids below, which no other module uses, and deletes exactly those rows in a finally.
// No sign-ins or sign-ups.
import { PrismaClient } from '@prisma/client';
import { seedAllowed } from '../seed-guard.mjs';

// Seeded rows. Two titles one millisecond-free second apart across midnight UTC must land on different days.
const SEED_MOVIES = [
  { tmdbId: 15, title: 'e2e history late', updatedAt: '2003-03-10T23:59:59.000Z' },
  { tmdbId: 16, title: 'e2e history early', updatedAt: '2003-03-11T00:00:00.000Z' },
];
const RUN_SHOW = 60059; // S1 E1-E3 on the 11th (one row, a run), S2 E5 alone on the 10th
const GAP_SHOW = 1668; // S1 E1 and E3 on the 10th (one row, not a run)
const SEED_EPISODES = [
  [RUN_SHOW, 1, 1, '2003-03-11T10:00:00.000Z'],
  [RUN_SHOW, 1, 2, '2003-03-11T10:00:00.000Z'],
  [RUN_SHOW, 1, 3, '2003-03-11T10:00:00.000Z'],
  [RUN_SHOW, 2, 5, '2003-03-10T09:00:00.000Z'],
  [GAP_SHOW, 1, 1, '2003-03-10T10:30:00.000Z'],
  [GAP_SHOW, 1, 3, '2003-03-10T11:00:00.000Z'],
];
// What /history?year=2003 must render, in order: [day, heading, [[entry, href, label or null], ...]].
const EXPECTED = [
  ['2003-03-11', 'Tue, Mar 11, 2003', [
    [`episodes:${RUN_SHOW}`, `/series/${RUN_SHOW}`, 'S1 E1-E3'],
    ['movie:16', '/movies/16', null],
  ]],
  ['2003-03-10', 'Mon, Mar 10, 2003', [
    ['movie:15', '/movies/15', null],
    [`episodes:${GAP_SHOW}`, `/series/${GAP_SHOW}`, '2 episodes'],
    [`episodes:${RUN_SHOW}`, `/series/${RUN_SHOW}/season/2/episode/5`, 'S2 E5'],
  ]],
];

const MOVIE_ID = 11; // used by no other module
const MOVIE = `/movies/${MOVIE_ID}`;
const ENTRY = `[data-history-entry="movie:${MOVIE_ID}"]`;

export default async function historyChecks({ page, base, test }) {
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const avatar = () =>
    page.locator('nav button').filter({ has: page.locator('img[alt="E2E Tester"], :text-is("ET")') }).first();
  const utcDay = () => new Date().toISOString().slice(0, 10);

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
    return res;
  };
  // Run `action` and wait for the status write's server-action POST.
  const statusWrite = async (action) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && 'next-action' in q.headers() && body.includes(String(MOVIE_ID)) && body.includes('"status"');
    }, { timeout: 15000 });
    done.catch(() => {}); // avoid an unhandled rejection if action() throws first
    await action();
    await done;
  };
  // The hero back to unwatched; a failed earlier run may have left it watched.
  const clearHero = async () => {
    await open(MOVIE);
    await btn('Mark as watched').or(btn('Mark as unwatched')).waitFor({ timeout: 15000 });
    if (await btn('Mark as unwatched').count()) {
      await statusWrite(() => btn('Mark as unwatched').click());
      await btn('Mark as watched').waitFor({ timeout: 15000 });
    }
  };
  const openHistory = async (path = '/history') => {
    await open(path);
    await page.getByRole('heading', { level: 1, name: 'Your history', exact: true }).waitFor({ timeout: 15000 });
  };

  try {
    await clearHero();

    await test('history: a movie marked watched is the newest entry, under an absolute UTC date', async () => {
      const before = utcDay();
      await statusWrite(() => btn('Mark as watched').click());
      await btn('Mark as unwatched').waitFor({ timeout: 15000 });
      await openHistory();
      if (!(await page.getByText('Based on when you marked titles as watched.', { exact: true }).count())) {
        throw new Error('the "Based on when you marked" line is missing');
      }
      const day = page.locator('section[data-history-day]').first();
      const iso = await day.getAttribute('data-history-day');
      if (iso !== before && iso !== utcDay()) throw new Error(`the first day is ${iso}, not today (UTC)`);
      const label = (await day.getByRole('heading', { level: 2 }).innerText()).trim();
      if (!/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(label)) throw new Error(`day label "${label}"`);
      const href = await day.locator(`${ENTRY} a`).first().getAttribute('href');
      if (href !== MOVIE) throw new Error(`the entry links to "${href}"`);
      // Days are in descending order.
      const days = await page.locator('section[data-history-day]').evaluateAll((els) => els.map((e) => e.dataset.historyDay));
      if (days.some((d, i) => i > 0 && d >= days[i - 1])) throw new Error(`days out of order: ${days.join(', ')}`);
      return `${label}: movie:${MOVIE_ID} -> ${href}; ${days.length} day(s) on the page`;
    });

    await test('history: the year select filters by year, and a page past the end goes to the last page', async () => {
      const year = String(new Date().getUTCFullYear());
      await openHistory();
      await page.locator('[data-filter="year"] button').first().click();
      await page.getByRole('option', { name: year, exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/history' && u.searchParams.get('year') === year, { timeout: 15000 });
      await page.locator(ENTRY).first().waitFor({ timeout: 15000 });
      await openHistory(`/history?year=${year}&page=9999`);
      const url = new URL(page.url());
      if (url.searchParams.get('page') === '9999') throw new Error('page 9999 did not redirect');
      if (url.searchParams.get('year') !== year) throw new Error(`the redirect dropped the year: ${url.search}`);
      await page.locator('section[data-history-day]').first().waitFor({ timeout: 15000 });
      return `?year=${year}; page 9999 -> ${url.pathname}${url.search}`;
    });

    await test('history: the avatar menu and /stats link to /history', async () => {
      await open('/stats?year=all');
      const link = page.getByRole('link', { name: 'See your history', exact: true });
      const href = await link.getAttribute('href');
      if (href !== '/history') throw new Error(`the /stats link goes to "${href}"`);
      await avatar().click();
      const item = page.getByRole('menuitem', { name: 'History', exact: true });
      await item.waitFor({ timeout: 5000 });
      await item.click();
      await page.waitForURL((u) => u.pathname === '/history', { timeout: 15000 });
      return '/stats link and avatar menu item reach /history';
    });
  } finally {
    try {
      await clearHero();
    } catch (e) {
      console.log(`history cleanup: ${e.message}`);
    }
  }

  // The seeded half: real rows through the page's real queries.
  process.loadEnvFile('.env');
  const guard = seedAllowed(process.env);
  if (!guard.ok) throw new Error(`refusing to seed: ${guard.reason}`);
  // Never log the email.
  const session = await (await page.request.get(base + '/api/auth/session')).json();
  const email = session?.user?.email;
  if (!email) throw new Error('no signed-in session');

  const db = new PrismaClient();
  let clean = async () => {};
  try {
    const user = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw new Error('signed-in user not found in the database');
    const userId = user.id;
    // Exactly the seeded keys; also what an aborted run left behind.
    clean = async () => {
      await db.watchStatus.deleteMany({
        where: { userId, mediaType: 'movie', tmdbId: { in: SEED_MOVIES.map((m) => m.tmdbId) } },
      });
      await db.episodeWatch.deleteMany({ where: { userId, showId: { in: [RUN_SHOW, GAP_SHOW] } } });
    };
    await clean();
    await db.watchStatus.createMany({
      data: SEED_MOVIES.map((m) => ({
        userId, mediaType: 'movie', tmdbId: m.tmdbId, title: m.title, status: 'WATCHED', updatedAt: new Date(m.updatedAt),
      })),
    });
    await db.episodeWatch.createMany({
      data: SEED_EPISODES.map(([showId, seasonNumber, episodeNumber, at]) => ({
        userId, showId, seasonNumber, episodeNumber, watchedAt: new Date(at),
      })),
    });

    await test('history: seeded rows group by UTC day, newest first, with episodes collapsed per show', async () => {
      await openHistory('/history?year=2003');
      // Show names stream in after the page; the rows and their labels are there from the first paint.
      await page.locator('section[data-history-day] .animate-pulse').first().waitFor({ state: 'detached', timeout: 30000 });
      const got = await page.locator('section[data-history-day]').evaluateAll((sections) =>
        sections.map((s) => [
          s.dataset.historyDay,
          s.querySelector('h2')?.textContent.trim(),
          s.getAttribute('aria-labelledby') === s.querySelector('h2')?.id,
          [...s.querySelectorAll('li[data-history-entry]')].map((li) => [
            li.dataset.historyEntry,
            li.querySelector('a')?.getAttribute('href'),
            li.querySelector('a')?.textContent ?? '',
          ]),
        ]),
      );
      if (got.length !== EXPECTED.length) throw new Error(`${got.length} day(s): ${got.map((d) => d[0]).join(', ')}`);
      EXPECTED.forEach(([day, heading, rows], i) => {
        const [gotDay, gotHeading, labelled, gotRows] = got[i];
        if (gotDay !== day || gotHeading !== heading) throw new Error(`day ${i + 1} is ${gotDay} "${gotHeading}"`);
        if (!labelled) throw new Error(`${day} is not labelled by its heading`);
        const keys = gotRows.map((r) => r[0]).join(', ');
        if (keys !== rows.map((r) => r[0]).join(', ')) throw new Error(`${day} rows: ${keys}`);
        rows.forEach(([entry, href, label], j) => {
          if (gotRows[j][1] !== href) throw new Error(`${day} ${entry} links to ${gotRows[j][1]}`);
          if (label && !gotRows[j][2].endsWith(label)) throw new Error(`${day} ${entry} reads "${gotRows[j][2]}"`);
        });
      });
      if (await page.getByText(/more that day$/).count()) throw new Error('an uncapped day says "more that day"');
      return EXPECTED.map(([day, , rows]) => `${day}: ${rows.map((r) => r[2] ?? r[0]).join(', ')}`).join(' | ');
    });

    await test('history: the year filter keeps other years out, and all time reaches back to the seeded year', async () => {
      await openHistory('/history?year=2004');
      await page.getByText('Nothing marked in 2004.', { exact: true }).waitFor({ timeout: 15000 });
      if (await page.locator('section[data-history-day]').count()) throw new Error('2004 lists days');
      const allTime = await page.getByRole('link', { name: 'See all time', exact: true }).getAttribute('href');
      if (allTime !== '/history') throw new Error(`"See all time" goes to "${allTime}"`);
      // The select offers every year down to the oldest entry.
      await page.locator('[data-filter="year"] button').first().click();
      await page.getByRole('option', { name: '2003', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/history' && u.searchParams.get('year') === '2003', { timeout: 15000 });
      await page.locator('section[data-history-day="2003-03-10"]').waitFor({ timeout: 15000 });
      return '2004 is empty; the select reaches 2003';
    });
  } finally {
    try {
      await clean();
    } catch (e) {
      console.log(`history seed cleanup: ${e.message}`);
    }
    await db.$disconnect();
  }
}
