// /history for the seeded user. Selectors mirror src/features/history/HistoryView.tsx: each day is a
// section[data-history-day="YYYY-MM-DD"] under an absolute date heading, each row an li[data-history-entry]
// ("movie:<id>", "tv:<id>" or "episodes:<showId>"); the year select sits in [data-filter="year"].
// Structure only, and it makes its own entry: it marks one movie watched through the real hero control (no
// Prisma) and puts it back to unwatched in a finally. No sign-ins or sign-ups.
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
}
