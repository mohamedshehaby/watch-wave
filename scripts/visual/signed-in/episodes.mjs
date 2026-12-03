// Episode tracking checks (Game of Thrones 1399, season 1 = 10 aired episodes) for the seeded user.
// Every write waits for ITS server-action POST before the page reloads, so a reload proves the database
// holds the row, not just the optimistic cache.
const SHOW = 1399;
const S1 = '/series/1399/season/1';
const EP = (n) => `${S1}/episode/${n}`;

export default async function episodesChecks({ page, base, test }) {
  const fail = (m) => { throw new Error(m); };
  const T = 15000;

  const go = async (path, p = page) => {
    let res = await p.goto(base + path, { waitUntil: 'load' });
    // A suspended Neon compute can answer the first query with 500 while it wakes; retry once.
    if (res.status() === 500) {
      await p.waitForTimeout(3000);
      res = await p.goto(base + path, { waitUntil: 'load' });
    }
    return res;
  };
  const reload = () => page.reload({ waitUntil: 'load' });
  const progress = () => page.locator('[data-season-progress]');
  const waitProgress = (text) => progress().getByText(text, { exact: true }).waitFor({ timeout: T });
  const seasonBtn = (name) => page.getByRole('button', { name, exact: true });

  // Arm the wait for the write action's POST BEFORE the click. getCurrentUser/getWatchedEpisodes are also
  // next-action POSTs, so match the body: the show id plus a field only the write actions send
  // ("watched" for setEpisodeWatched / setSeasonWatched; "episodeNumbers" for the season one).
  const writeAndWait = async (click, field = '"watched"') => {
    const posted = page.waitForResponse(
      (r) => {
        const q = r.request();
        const body = q.postData() || '';
        return q.method() === 'POST' && 'next-action' in q.headers() && body.includes(String(SHOW)) && body.includes(field);
      },
      { timeout: T },
    );
    posted.catch(() => {});
    await click();
    const r = await posted;
    if (!r.ok()) fail(`write action answered ${r.status()}`);
  };

  const seasonUnwatch = async () => {
    await writeAndWait(() => seasonBtn('Mark season unwatched').click(), '"episodeNumbers"');
    await waitProgress('0 of 10 watched');
  };
  const checkbox1 = () => page.getByRole('checkbox', { name: 'Mark episode 1 as watched' });
  const homeLink = (href) => page.locator(`[data-continue-watching] a[href="${href}"]`);
  const gotoHome = async () => {
    await go('/');
    await page.getByRole('heading', { name: 'Trending This Week' }).first().waitFor({ timeout: T });
  };

  try {
    await test('episodes: reset', async () => {
      const res = await go(S1);
      if (res.status() !== 200) fail(`${S1} returned ${res.status()}`);
      await progress().waitFor({ timeout: T });
      if ((await progress().getByText('0 of 10 watched', { exact: true }).count())) return 'already 0 of 10';
      if (await seasonBtn('Mark season watched').count()) {
        await writeAndWait(() => seasonBtn('Mark season watched').click(), '"episodeNumbers"');
        await waitProgress('10 of 10 watched');
      }
      await seasonUnwatch();
      await reload();
      await waitProgress('0 of 10 watched');
      return 'reset to 0 of 10';
    });

    await test('episodes: checkbox marks one episode', async () => {
      await go(S1);
      await waitProgress('0 of 10 watched');
      await writeAndWait(() => checkbox1().click({ force: true }));
      await waitProgress('1 of 10 watched');
      await reload();
      await waitProgress('1 of 10 watched');
      if (!(await checkbox1().isChecked())) fail('episode 1 not checked after reload');
      const anchors = await checkbox1().locator('xpath=ancestor::a').count();
      if (anchors) fail('checkbox sits inside an <a>');
      return '1 of 10, persisted, no <a> ancestor';
    });

    await test('episodes: checkbox tap target is at least 24x24 and padding taps toggle it (390px)', async () => {
      const orig = page.viewportSize();
      await page.setViewportSize({ width: 390, height: 844 });
      try {
        await go(S1);
        await waitProgress('1 of 10 watched');
        const hit = checkbox1().locator('xpath=ancestor::*[@data-slot="checkbox-content"][1]');
        await hit.scrollIntoViewIfNeeded(); // page.mouse clicks use viewport coordinates
        const box = await hit.boundingBox();
        if (!box || box.width < 24 || box.height < 24) fail(`hit area is ${box && `${box.width}x${box.height}`}, under 24x24`);
        const ctl = await hit.locator('[data-slot="checkbox-control"]').boundingBox();
        // 2px inside the label's top-left corner: padding, outside the 16px control (episode 1 is checked, so this unticks it).
        const pad = { x: box.x + 2, y: box.y + 2 };
        if (pad.x >= ctl.x || pad.y >= ctl.y) fail('probe point is not in the padding');
        await writeAndWait(() => page.mouse.click(pad.x, pad.y));
        await waitProgress('0 of 10 watched');
        await writeAndWait(() => page.mouse.click(pad.x, pad.y));
        await waitProgress('1 of 10 watched');
        return `hit ${Math.round(box.width)}x${Math.round(box.height)}, padding tap toggled off and on`;
      } finally {
        await page.setViewportSize(orig);
      }
    });

    await test('episodes: episode page toggle', async () => {
      await go(EP(2));
      const mark = page.getByRole('button', { name: 'Mark as watched', exact: true });
      await mark.waitFor({ timeout: T });
      await writeAndWait(() => mark.click());
      const done = page.getByRole('button', { name: 'Watched', exact: true });
      await done.waitFor({ timeout: T });
      if ((await done.getAttribute('aria-pressed')) !== 'true') fail('aria-pressed not true');
      await reload();
      await done.waitFor({ timeout: T });
      if ((await done.getAttribute('aria-pressed')) !== 'true') fail('aria-pressed not true after reload');
      await go(S1);
      await waitProgress('2 of 10 watched');
      return 'Watched, pressed, persisted; season reads 2 of 10';
    });

    await test('episodes: series progress line', async () => {
      await go(`/series/${SHOW}`);
      const line = page.locator('[data-series-progress]');
      await line.waitFor({ timeout: T });
      const t = (await line.textContent())?.trim();
      if (!/^2 of \d+ episodes watched$/.test(t)) fail(`series progress is "${t}"`);
      return t;
    });

    await test('episodes: continue watching links to the next episode', async () => {
      await gotoHome();
      const a = homeLink(EP(3));
      await a.waitFor({ timeout: T });
      const t = await a.textContent();
      if (!t.includes('S1 · E3')) fail(`card text is "${t}"`);
      const row = await page.locator('[data-continue-watching]').boundingBox();
      const trend = await page.getByRole('heading', { name: 'Trending This Week' }).first().boundingBox();
      if (!(row.y < trend.y)) fail(`row y ${row.y} not above Trending y ${trend.y}`);
      return 'S1 · E3, above Trending This Week';
    });

    await test('episodes: mark season watched rolls to the next season', async () => {
      await go(S1);
      await waitProgress('2 of 10 watched');
      await writeAndWait(() => seasonBtn('Mark season watched').click(), '"episodeNumbers"');
      await waitProgress('10 of 10 watched');
      await seasonBtn('Mark season unwatched').waitFor({ timeout: T });
      await reload();
      await waitProgress('10 of 10 watched');
      await gotoHome();
      const a = homeLink('/series/1399/season/2/episode/1');
      await a.waitFor({ timeout: T });
      const t = await a.textContent();
      if (!t.includes('S2 · E1')) fail(`card text is "${t}"`);
      return '10 of 10, home points at S2 · E1';
    });

    await test('episodes: status codes unchanged when signed in', async () => {
      const want = { [S1]: 200, [EP(1)]: 200, '/series/1399/season/99': 404, [`${S1}/episode/999`]: 404 };
      const got = [];
      for (const [path, code] of Object.entries(want)) {
        const res = await go(path);
        if (res.status() !== code) fail(`${path} returned ${res.status()}, want ${code}`);
        got.push(`${res.status()}`);
      }
      return got.join('/');
    });
  } finally {
    // Always leave the show untracked, even when a check above threw.
    await test('episodes: cleanup', async () => {
      await go(S1);
      await progress().waitFor({ timeout: T });
      if (!(await progress().getByText('0 of 10 watched', { exact: true }).count())) {
        if (await seasonBtn('Mark season watched').count()) {
          await writeAndWait(() => seasonBtn('Mark season watched').click(), '"episodeNumbers"');
          await waitProgress('10 of 10 watched');
        }
        await seasonUnwatch();
      }
      await reload();
      await waitProgress('0 of 10 watched');
      await gotoHome();
      if (await page.locator('[data-continue-watching] a[href^="/series/1399/"]').count()) fail('home still links to 1399');
      await go(`/series/${SHOW}`);
      // Signed in and the 2 of N line is gone: give the hook time to resolve before counting.
      await page.waitForTimeout(2000);
      if (await page.locator('[data-series-progress]').count()) fail('series progress still shown');
      return 'back to 0 of 10, no home link, no series line';
    });
  }

  await test('episodes: nothing renders signed out', async () => {
    const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const p = await ctx.newPage();
      const settle = async (path) => {
        const res = await go(path, p);
        if (res.status() !== 200) fail(`${path} returned ${res.status()}`);
        // Positive hydrated signal (navbar shows Sign In once the user query resolves), then give hooks a beat.
        await p.getByRole('link', { name: 'Sign In', exact: true }).first().waitFor({ timeout: T });
        await p.waitForTimeout(1500);
      };
      await settle(S1);
      if (await p.locator('[data-season-progress]').count()) fail('season progress rendered signed out');
      if (await p.getByRole('checkbox').count()) fail('checkbox rendered signed out');
      await settle(EP(2));
      if (await p.getByRole('button', { name: /^(Mark as watched|Watched)$/ }).count()) fail('episode toggle rendered signed out');
      await settle(`/series/${SHOW}`);
      if (await p.locator('[data-series-progress]').count()) fail('series progress rendered signed out');
      await settle('/');
      if (await p.locator('[data-continue-watching]').count()) fail('continue watching rendered signed out');
      return 'all absent';
    } finally {
      await ctx.close();
    }
  });
}
