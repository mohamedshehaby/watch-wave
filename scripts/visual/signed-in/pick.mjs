// Pick something to watch (/pick), signed in. Puts two movies on the Watchlist from their heroes, then checks the
// links in, "Pick another", the real HeroUI filters, Back, "Mark as watched" and the reset link. Other modules
// clean up after themselves, but it never assumes these two are the only titles. `finally` removes both rows.
const MOVIES = ['/movies/634649', '/movies/969681'];

export default async function pickChecks({ page, base, test }) {
  const T = 20000;
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const card = () => page.locator('[data-pick]');
  const shown = () => card().getAttribute('data-pick');

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
  };
  // /pick streams its card, and the status controls appear once the session is known: hydrated by then.
  const openPick = async (path = '/pick') => {
    await open(path);
    await card().waitFor({ timeout: T });
    await btn('Remove from watchlist').waitFor({ timeout: T });
  };
  // Arm the wait for setWatchStatus's POST (its body has the id and a "status" field) before clicking.
  const save = async (button, id) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && !!q.headers()['next-action'] && body.includes(id) && body.includes('"status"');
    }, { timeout: T });
    done.catch(() => {}); // avoid an unhandled rejection if the click itself stalls first
    await button.click();
    const res = await done;
    if (res.status() !== 200) throw new Error(`setWatchStatus answered ${res.status()}`);
  };
  // Puts a movie in one state through its hero: on the Watchlist, or neither on it nor watched.
  const setHero = async (path, onList) => {
    const id = path.split('/').pop();
    await open(path);
    await btn('Add to watchlist').or(btn('Remove from watchlist')).waitFor({ timeout: T });
    if (await btn('Mark as unwatched').count()) {
      await save(btn('Mark as unwatched'), id);
      await btn('Mark as watched').waitFor({ timeout: T });
      await page.waitForFunction(() => !document.querySelector('button[aria-disabled="true"]'), null, { timeout: T });
    }
    const button = btn(onList ? 'Add to watchlist' : 'Remove from watchlist');
    if (await button.count()) {
      await save(button, id);
      await btn(onList ? 'Remove from watchlist' : 'Add to watchlist').waitFor({ timeout: T });
    }
  };

  try {
    await test('pick: the avatar menu and the Watchlist tab lead to /pick', async () => {
      for (const path of MOVIES) await setHero(path, true);
      await open('/watchlist');
      await page.locator('main').getByRole('link', { name: 'Pick for me', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/pick', { timeout: T });
      await card().waitFor({ timeout: T });

      await open('/');
      await page.locator('nav button').filter({ has: page.locator('img[alt="E2E Tester"], :text-is("ET")') }).first().click();
      await page.evaluate(() => { window.__marker = 'alive'; });
      await page.getByRole('menuitem', { name: 'Pick for me', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/pick', { timeout: T });
      await page.getByRole('heading', { level: 1, name: 'Pick something to watch', exact: true }).waitFor({ timeout: T });
      if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('the menu did a full page load');
      return 'both links reach /pick, the menu without a reload';
    });

    await test('pick: "Pick another" never repeats a title back to back, without a request, and keeps focus', async () => {
      await openPick();
      const seen = [await shown()];
      const posts = [];
      const onRequest = (r) => { if (r.method() === 'POST' && r.headers()['next-action']) posts.push(r.url()); };
      await page.waitForTimeout(1000);
      page.on('request', onRequest);
      await btn('Pick another').focus();
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Enter');
        await page.waitForFunction((was) => document.querySelector('[data-pick]')?.dataset.pick !== was, seen[seen.length - 1], { timeout: 5000 });
        seen.push(await shown());
      }
      page.off('request', onRequest);
      if (posts.length) throw new Error(`${posts.length} server action(s) while picking`);
      if (!(await btn('Pick another').evaluate((b) => b === document.activeElement))) throw new Error('the button lost focus');
      const live = await card().locator('[aria-live="polite"]').textContent();
      const title = await card().getByRole('heading', { level: 2 }).textContent();
      if (!live.startsWith(title)) throw new Error(`announced "${live}", shown "${title}"`);
      return seen.join(' -> ');
    });

    await test('pick: Back from "View details" returns to the same title', async () => {
      await openPick();
      await btn('Pick another').click();
      const before = await shown();
      await card().getByRole('link', { name: 'View details', exact: true }).click();
      await page.waitForURL((u) => /^\/(movies|series)\/\d+$/.test(u.pathname), { timeout: T });
      await page.goBack();
      await card().waitFor({ timeout: T });
      if ((await shown()) !== before) throw new Error(`was ${before}, Back shows ${await shown()}`);
      return before;
    });

    await test('pick: the Type filter goes to the URL; no match offers a reset; bad values are ignored', async () => {
      await openPick('/pick?type=person&time=7&genre=Nope');
      await page.locator('[data-filter="type"] button').first().click();
      await page.getByRole('option', { name: 'Movies', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/pick' && u.search === '?type=movie', { timeout: T });
      await card().waitFor({ timeout: T });
      if (!(await shown()).startsWith('movie:')) throw new Error(`Movies shows ${await shown()}`);
      // Neither movie is this short; another module's leftover could be, so accept a card too.
      await open('/pick?type=movie&time=30');
      const none = page.getByText('No titles on your Watchlist match these filters.', { exact: true });
      await none.or(card()).waitFor({ timeout: T });
      const empty = await none.count();
      await page.getByRole('link', { name: 'Reset filters', exact: true }).last().click();
      await page.waitForURL((u) => u.pathname === '/pick' && u.search === '', { timeout: T });
      await card().waitFor({ timeout: T });
      return `?type=movie shows a movie; 30 minutes: ${empty ? 'no match' : 'a match'}, then reset`;
    });

    await test('pick: fits at 390px', { width: 390, height: 844 }, async () => {
      await openPick();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 0) throw new Error(`overflows by ${over}px`);
      return 'no horizontal overflow';
    });

    await test('pick: "Mark as watched" keeps the title on screen, then leaves it out', async () => {
      await openPick('/pick?type=movie');
      const ours = MOVIES.map((m) => `movie:${m.split('/').pop()}`);
      for (let i = 0; i < 200 && !ours.includes(await shown()); i++) await btn('Pick another').click();
      const marked = await shown();
      if (!ours.includes(marked)) throw new Error('never reached one of the two movies');
      await save(btn('Mark as watched'), marked.split(':')[1]);
      await btn('Mark as unwatched').waitFor({ timeout: T });
      await page.waitForTimeout(2500); // the router.refresh that follows a save
      if ((await shown()) !== marked) throw new Error('the refresh replaced the title');
      await btn('Pick another').click();
      for (let i = 0; i < 4; i++) {
        if ((await shown()) === marked) throw new Error('a watched title was picked again');
        if (await btn('Pick another').getAttribute('aria-disabled')) break;
        await btn('Pick another').click();
      }
      return `${marked} stayed, then left`;
    });
  } finally {
    // Leave the seeded user clean even when a check failed midway.
    for (const path of MOVIES) {
      try { await setHero(path, false); } catch { /* best effort */ }
    }
  }
}
