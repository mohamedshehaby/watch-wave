// Watchlist / Watched hero toggles and the /watchlist page, signed in. Ids are the harness's detail ids.
export default async function watchlistChecks({ page, base, test }) {
  const MOVIE = '/movies/969681';
  const SERIES = '/series/51025';
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const add = () => btn('Add to watchlist');
  const watch = () => btn('Mark as watched');
  // The label carries the state (no aria-pressed): waiting for it to be visible is the assertion.
  const shown = (loc) => loc.waitFor({ state: 'visible', timeout: 15000 });

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    return res;
  };
  // Click, then wait for the setWatchStatus POST itself (next-action, body carries the tmdb id and a status
  // field; getTitleState and the session lookup are also next-action POSTs but have no status field),
  // then for the buttons to leave their pending/disabled state. The optimistic flip alone proves nothing.
  const clickAndSettle = async (loc, id = '969681') => {
    const posted = page.waitForResponse(
      (r) => {
        const q = r.request();
        const body = q.postData() || '';
        return q.method() === 'POST' && 'next-action' in q.headers() && body.includes(id) && body.includes('"status"');
      },
      { timeout: 15000 },
    );
    posted.catch(() => {}); // avoid an unhandled rejection if the click itself stalls first
    await loc.click();
    await posted;
    await page.waitForFunction(() => !document.querySelector('button[aria-disabled="true"]'), null, { timeout: 15000 });
  };
  const reset = async () => {
    await open(MOVIE);
    // Status buttons render null until getTitleState resolves; wait for one, or count() below can be vacuous.
    await add().or(btn('Remove from watchlist')).waitFor({ timeout: 15000 });
    for (const name of ['Remove from watchlist', 'Mark as unwatched']) {
      const b = btn(name);
      if (await b.count()) {
        await clickAndSettle(b);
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
        await shown(add());
        await shown(watch());
        const [a, w, s] = await Promise.all([add().boundingBox(), watch().boundingBox(), btn('Share').boundingBox()]);
        if (!a || !w || !s) throw new Error(`${path}: a toggle or Share has no bounding box`);
        if (!(a.x < s.x && w.x < s.x)) throw new Error(`${path}: toggles are not left of Share`);
      }
      return 'movie and series: two unpressed toggles left of Share';
    });

    await test('W2: Add to watchlist persists across reload', async () => {
      await open(MOVIE);
      await clickAndSettle(add());
      await shown(btn('Remove from watchlist'));
      await page.reload({ waitUntil: 'load' });
      await shown(btn('Remove from watchlist'));
      return 'pressed, still pressed after reload';
    });

    await test('W2s: series Add to watchlist persists across reload', async () => {
      await open(SERIES);
      try {
        await shown(add());
        await clickAndSettle(add(), '51025');
        await shown(btn('Remove from watchlist'));
        await page.reload({ waitUntil: 'load' });
        await shown(btn('Remove from watchlist'));
      } finally {
        // The outer reset() only cleans the movie; remove the series entry here.
        await open(SERIES);
        await add().or(btn('Remove from watchlist')).waitFor({ timeout: 15000 });
        if (await btn('Remove from watchlist').count()) {
          await clickAndSettle(btn('Remove from watchlist'), '51025');
          await shown(add());
        }
      }
      return 'series pressed, still pressed after reload, removed';
    });

    await test('W3: Mark as watched replaces the watchlist status', async () => {
      await open(MOVIE);
      await clickAndSettle(watch());
      await shown(btn('Mark as unwatched'));
      await shown(add());
      return 'watched pressed, watchlist unpressed';
    });

    await test('W4: /watchlist?tab=watched lists the movie', async () => {
      const res = await open('/watchlist?tab=watched');
      if (res.status() !== 200) throw new Error(`returned ${res.status()}`);
      const h1 = (await page.locator('main h1').first().textContent())?.trim();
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
      await clickAndSettle(btn('Mark as unwatched'));
      await shown(watch());
      await shown(add());
      await open('/watchlist?tab=watched');
      await tab('Watched').waitFor({ timeout: 15000 });
      if (await page.locator(`a[href="${MOVIE}"]`).count()) throw new Error('movie still listed under Watched');
      const n = Number((await tab('Watched').textContent()).match(/(\d+)\s*$/)?.[1]);
      if (n === 0) await page.getByText('Nothing marked as watched yet.', { exact: true }).waitFor({ timeout: 15000 });
      return `link gone; Watched count ${n}`;
    });

    // The detail page is cached (ISR) and carries no user state, so the heart learns it from getTitleState()
    // in the browser. 680 is a title no other harness file touches.
    await test('W8: the hero heart on a cached movie page adds, survives a reload, lists on /favorites and removes', async () => {
      const HEART = '/movies/680';
      const heartOff = () => btn('Add to favorites').first();
      const heartOn = () => btn('Remove from favorites').first();
      // Click, then wait for the toggleFavorite POST itself (its body carries the id and "want").
      const toggle = async (loc) => {
        const posted = page.waitForResponse(
          (r) => {
            const q = r.request();
            const body = q.postData() || '';
            return q.method() === 'POST' && 'next-action' in q.headers() && body.includes('680') && body.includes('"want"');
          },
          { timeout: 15000 },
        );
        posted.catch(() => {});
        await loc.click();
        await posted;
      };
      // The heart is "Add to favorites" in the cached HTML; it is the real state only once the status
      // controls (same session-gated reads) are up and the isFavorite read has had time to land.
      const settled = async () => {
        await add().or(btn('Remove from watchlist')).first().waitFor({ timeout: 20000 });
        await page.waitForTimeout(1500);
      };
      try {
        const res = await open(HEART);
        const cache = res.headers()['cache-control'] || '';
        if (res.status() !== 200) throw new Error(`${HEART} returned ${res.status()}`);
        await settled();
        if (await heartOn().count()) await toggle(heartOn()); // left over from an aborted run
        await shown(heartOff());
        await toggle(heartOff());
        await shown(heartOn());
        await page.reload({ waitUntil: 'load' });
        await shown(heartOn());
        await open('/favorites');
        await page.locator(`a[href="${HEART}"]`).first().waitFor({ timeout: 20000 });
        await open(HEART);
        await shown(heartOn());
        await toggle(heartOn());
        await shown(heartOff());
        await page.reload({ waitUntil: 'load' });
        await settled();
        if (await heartOn().count()) throw new Error('still a favorite after removing it and reloading');
        return `empty, added, filled after reload, on /favorites, removed (Cache-Control: ${cache || 'none'})`;
      } finally {
        await open(HEART).catch(() => {});
        await settled().catch(() => {});
        if (await heartOn().count().catch(() => 0)) await toggle(heartOn()).catch(() => {});
      }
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
