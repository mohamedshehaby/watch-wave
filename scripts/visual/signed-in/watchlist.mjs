// Watchlist / Watched hero toggles and the /watchlist page, signed in. Ids are the harness's detail ids.
export default async function watchlistChecks({ page, base, test }) {
  const MOVIE = '/movies/969681';
  const SERIES = '/series/51025';
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const add = () => btn('Add to watchlist');
  const watch = () => btn('Mark as watched');
  const pressed = async (loc) => loc.getAttribute('aria-pressed');
  const expectPressed = async (loc, want, what) => {
    await loc.waitFor({ timeout: 15000 });
    const got = await pressed(loc);
    if (got !== want) throw new Error(`${what} aria-pressed is "${got}", want "${want}"`);
  };

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    return res;
  };
  const reset = async () => {
    await open(MOVIE);
    await btn('Share').waitFor({ timeout: 15000 });
    for (const name of ['Remove from watchlist', 'Mark as unwatched']) {
      const b = btn(name);
      if (await b.count()) {
        await b.click();
        await page.getByRole('button', { name: name === 'Remove from watchlist' ? 'Add to watchlist' : 'Mark as watched', exact: true }).waitFor({ timeout: 15000 });
      }
    }
  };
  const tab = (label) => page.getByRole('tab', { name: new RegExp(`^${label}\\b`) });

  try {
    await reset();

    await test('W1: both hero toggles present, unpressed, left of Share', async () => {
      for (const path of [MOVIE, SERIES]) {
        const res = await open(path);
        if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
        await expectPressed(add(), 'false', `${path} Add to watchlist`);
        await expectPressed(watch(), 'false', `${path} Mark as watched`);
        const [a, w, s] = await Promise.all([add().boundingBox(), watch().boundingBox(), btn('Share').boundingBox()]);
        if (!(a.x < s.x && w.x < s.x)) throw new Error(`${path}: toggles are not left of Share`);
      }
      return 'movie and series: two unpressed toggles left of Share';
    });

    await test('W2: Add to watchlist persists across reload', async () => {
      await open(MOVIE);
      await add().click();
      await expectPressed(btn('Remove from watchlist'), 'true', 'after click');
      await page.reload({ waitUntil: 'load' });
      await expectPressed(btn('Remove from watchlist'), 'true', 'after reload');
      return 'pressed, still pressed after reload';
    });

    await test('W3: Mark as watched replaces the watchlist status', async () => {
      await open(MOVIE);
      await watch().click();
      await expectPressed(btn('Mark as unwatched'), 'true', 'Mark as unwatched');
      await expectPressed(add(), 'false', 'Add to watchlist');
      return 'watched pressed, watchlist unpressed';
    });

    await test('W4: /watchlist?tab=watched lists the movie', async () => {
      const res = await open('/watchlist?tab=watched');
      if (res.status() !== 200) throw new Error(`returned ${res.status()}`);
      const h1 = (await page.locator('h1').first().textContent())?.trim();
      if (h1 !== 'Watchlist') throw new Error(`h1 is "${h1}"`);
      const watched = tab('Watched');
      await watched.waitFor({ timeout: 15000 });
      if ((await watched.getAttribute('aria-selected')) !== 'true') throw new Error('Watched tab not selected');
      const n = Number((await watched.textContent()).match(/(\d+)\s*$/)?.[1]);
      if (!(n >= 1)) throw new Error(`Watched count is ${n}`);
      await page.locator(`a[href="${MOVIE}"]`).first().waitFor({ timeout: 15000 });
      await open('/watchlist');
      await tab('Watchlist').waitFor({ timeout: 15000 });
      if (await page.locator(`a[href="${MOVIE}"]`).count()) throw new Error('/watchlist also lists the watched movie');
      return `Watched selected, count ${n}, link present; absent on /watchlist`;
    });

    await test('W5: tab click goes to /watchlist; bogus tab falls back', async () => {
      await open('/watchlist?tab=watched');
      await tab('Watchlist').click();
      await page.waitForURL((u) => u.pathname === '/watchlist' && u.search === '', { timeout: 15000 });
      if ((await tab('Watchlist').getAttribute('aria-selected')) !== 'true') throw new Error('Watchlist tab not selected');
      const res = await open('/watchlist?tab=bogus');
      if (res.status() !== 200) throw new Error(`bogus returned ${res.status()}`);
      await tab('Watchlist').waitFor({ timeout: 15000 });
      if ((await tab('Watchlist').getAttribute('aria-selected')) !== 'true') throw new Error('bogus: Watchlist tab not selected');
      return 'URL is exactly /watchlist; bogus -> 200 with Watchlist selected';
    });

    await test('W6: Mark as unwatched clears it everywhere', async () => {
      await open(MOVIE);
      await btn('Mark as unwatched').click();
      await expectPressed(watch(), 'false', 'Mark as watched');
      await expectPressed(add(), 'false', 'Add to watchlist');
      await open('/watchlist?tab=watched');
      await tab('Watched').waitFor({ timeout: 15000 });
      if (await page.locator(`a[href="${MOVIE}"]`).count()) throw new Error('movie still listed under Watched');
      const n = Number((await tab('Watched').textContent()).match(/(\d+)\s*$/)?.[1]);
      if (n === 0) await page.getByText('Nothing marked as watched yet.', { exact: true }).waitFor({ timeout: 15000 });
      return `link gone; Watched count ${n}`;
    });

    await test('W7: signed out sees no toggles and is sent to /auth', async () => {
      const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
      try {
        const p = await ctx.newPage();
        await p.goto(base + '/watchlist', { waitUntil: 'load' });
        await p.waitForURL((u) => u.pathname === '/auth', { timeout: 15000 });
        await p.goto(base + MOVIE, { waitUntil: 'load' });
        await p.getByRole('button', { name: 'Share', exact: true }).waitFor({ timeout: 15000 });
        await p.waitForTimeout(1500);
        const n = await p.getByRole('button', { name: /^(Add to watchlist|Remove from watchlist|Mark as watched|Mark as unwatched)$/ }).count();
        if (n !== 0) throw new Error(`${n} status buttons visible signed out`);
        return '/watchlist -> /auth; movie page has 0 status buttons';
      } finally {
        await ctx.close();
      }
    });
  } finally {
    // Leave the seeded user clean even when a check failed midway.
    try { await reset(); } catch { /* best effort */ }
  }
}
