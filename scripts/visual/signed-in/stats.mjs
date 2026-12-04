// /stats for the seeded user. Selectors mirror src/features/stats/*: tiles carry data-stat/data-value,
// rating bins data-rating-bin/data-count (a visible list below 3 ratings, the chart's screen-reader table
// otherwise), the year select sits in [data-filter="year"].
// Writes only through the real hero controls (no Prisma) and puts the movie back to unwatched and unrated
// in a finally. No sign-ins or sign-ups (see account.mjs for the rate-limit budget).
const MOVIE_ID = 969681; // TMDB runtime 145 min, so one watched copy is at least 2 h
const MOVIE = `/movies/${MOVIE_ID}`;
const VALUE = 7;

export default async function statsChecks({ page, base, test }) {
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const anyRating = () =>
    page.getByRole('button', { name: /^(Rate this title|Your rating: \d+ out of 10\. Change rating)$/ });
  const dialog = () => page.getByRole('dialog', { name: 'Your rating', exact: true });
  const avatar = () =>
    page.locator('nav button').filter({ has: page.locator('img[alt="E2E Tester"], :text-is("ET")') }).first();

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
  // Run `action` and wait for its server-action POST (status and rating reads are POSTs too, without these fields).
  const posted = async (match, action) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && 'next-action' in q.headers() && match(body);
    }, { timeout: 15000 });
    done.catch(() => {}); // avoid an unhandled rejection if action() throws first
    await action();
    await done;
  };
  const statusWrite = (body) => body.includes(String(MOVIE_ID)) && body.includes('"status"');
  const ratingWrite = (value) => (body) => body.includes(`"tmdbId":${MOVIE_ID}`) && body.includes(`"value":${value}`);

  // The hero back to unwatched and unrated; a failed earlier run may have left either.
  const clearHero = async () => {
    await open(MOVIE);
    await btn('Mark as watched').or(btn('Mark as unwatched')).waitFor({ timeout: 15000 });
    if (await btn('Mark as unwatched').count()) {
      await posted(statusWrite, () => btn('Mark as unwatched').click());
      await btn('Mark as watched').waitFor({ timeout: 15000 });
    }
    await anyRating().first().waitFor({ timeout: 15000 });
    if (!(await btn('Rate this title').count())) {
      await anyRating().first().click();
      await dialog().waitFor({ timeout: 5000 });
      await posted(ratingWrite(null), () => dialog().getByRole('button', { name: 'Clear rating', exact: true }).click());
      await btn('Rate this title').waitFor({ timeout: 10000 });
    }
  };

  // One period's numbers; 0 for a tile or bin that is not rendered (empty library, no ratings).
  const readStats = async (path, { hours = false } = {}) => {
    await open(path);
    await page.getByRole('heading', { level: 1, name: 'Your stats', exact: true }).waitFor({ timeout: 15000 });
    // The hours tile streams in after the TMDB pass.
    if (hours) await page.locator('[data-stat="hours"]').waitFor({ timeout: 30000 });
    const read = async (selector, attr) => {
      const loc = page.locator(selector).first();
      return (await loc.count()) ? Number(await loc.getAttribute(attr)) : 0;
    };
    return {
      movies: await read('[data-stat="movies"]', 'data-value'),
      hours: await read('[data-stat="hours"]', 'data-value'),
      bin: await read(`[data-rating-bin="${VALUE}"]`, 'data-count'),
    };
  };

  let before;
  try {
    await clearHero();

    await test('stats: /stats renders for the signed-in user', async () => {
      before = await readStats('/stats');
      return `this year: ${before.movies} movies, ${before.bin} rated ${VALUE}`;
    });

    await test('stats: a movie marked watched and rated counts in this year', async () => {
      await open(MOVIE);
      await btn('Mark as watched').waitFor({ timeout: 15000 });
      await posted(statusWrite, () => btn('Mark as watched').click());
      await btn('Mark as unwatched').waitFor({ timeout: 15000 });
      await btn('Rate this title').click();
      await dialog().waitFor({ timeout: 5000 });
      await posted(ratingWrite(VALUE), () =>
        dialog().getByRole('button', { name: `Rate ${VALUE} out of 10`, exact: true }).click(),
      );
      await dialog().waitFor({ state: 'hidden', timeout: 5000 });

      const after = await readStats('/stats', { hours: true });
      if (after.movies !== before.movies + 1) throw new Error(`movies ${before.movies} -> ${after.movies}`);
      if (!(after.hours > 0)) throw new Error(`hours tile reads ${after.hours}`);
      if (after.bin !== before.bin + 1) throw new Error(`rating ${VALUE} bin ${before.bin} -> ${after.bin}`);
      return `movies ${before.movies} -> ${after.movies}, ${after.hours} h, bin ${VALUE}: ${before.bin} -> ${after.bin}`;
    });

    await test('stats: the year select switches to all time', async () => {
      await open('/stats');
      await page.locator('[data-filter="year"] button').first().click();
      await page.getByRole('option', { name: 'All time', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/stats' && u.searchParams.get('year') === 'all', { timeout: 15000 });
      // The select is controlled by the server's value, so its text flips only once the new page has rendered.
      await page.locator('[data-filter="year"]').getByText('All time', { exact: true }).first().waitFor({ timeout: 15000 });
      const movies = Number(await page.locator('[data-stat="movies"]').first().getAttribute('data-value'));
      if (!(movies >= 1)) throw new Error(`all time shows ${movies} movies`);
      return `?year=all, ${movies} movies`;
    });

    await test('stats: the Account page and the avatar menu link to /stats', async () => {
      await open('/profiles');
      const href = await page.getByRole('link', { name: 'See your stats', exact: true }).getAttribute('href');
      if (href !== '/stats') throw new Error(`Account link goes to "${href}"`);
      await avatar().click();
      const item = page.getByRole('menuitem', { name: 'Stats', exact: true });
      await item.waitFor({ timeout: 5000 });
      await item.click();
      await page.waitForURL((u) => u.pathname === '/stats', { timeout: 15000 });
      return 'Account link and avatar menu item reach /stats';
    });
  } finally {
    try {
      await clearHero();
    } catch (e) {
      console.log(`stats cleanup: ${e.message}`);
    }
  }
}
