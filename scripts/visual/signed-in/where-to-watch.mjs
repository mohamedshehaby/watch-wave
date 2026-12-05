// Where to watch, signed in: the account settings (the real HeroUI Autocompletes, which the RTL tests stub),
// the detail page's personal line, the genre-page switch and the Watchlist filter. TMDB availability changes
// daily, so it asserts structure, never a particular provider or title. It runs last (filename order) and makes
// no sign-in or sign-up; `finally` clears the settings and removes the watchlist row it added.
const MOVIE = '/movies/634649';
const GENRE = '/movies/genre/28';
const SUMMARY = /^\d+ (of your \d+ titles?|among your 200 most recently added titles)$/;

export default async function whereToWatch({ page, base, test }) {
  const section = () => page.locator('section[aria-labelledby="where-to-watch"]');
  const field = (label) =>
    section().locator('[data-slot="autocomplete"]').filter({ has: page.getByText(label, { exact: true }) });
  const value = (label) => field(label).locator('[data-slot="autocomplete-value"]');
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const toggle = () => page.getByRole('switch', { name: 'On my services', exact: true });
  // The detail page's providers section: the nearest <section> around its h2.
  const providers = () =>
    page.getByRole('heading', { level: 2, name: 'Where to watch', exact: true }).locator('xpath=ancestor::section[1]');
  const tags = () => section().locator('[data-slot="tag-group-list"]');
  let addedToWatchlist = false;

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    return res;
  };
  const openOk = async (path) => {
    const res = await open(path);
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
  };
  // Arm the wait for the server-action POST whose body carries every `needle` before acting, then act.
  // getCurrentUser and getServiceCatalogue are next-action POSTs too, but carry no "providerIds".
  const withAction = async (needles, action) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && !!q.headers()['next-action'] && needles.every((n) => body.includes(n));
    }, { timeout: 15000 });
    done.catch(() => {}); // avoid an unhandled rejection if action() throws first
    await action();
    const res = await done;
    if (res.status() !== 200) throw new Error(`action ${needles.join(' ')} answered ${res.status()}`);
  };
  // Open a HeroUI Autocomplete's popover, search, click the option, and close the popover. Its underlay
  // swallows clicks elsewhere, and Escape first clears the search text (SearchField), then closes it.
  const pick = async (label, searchLabel, option) => {
    await field(label).locator('[data-slot="autocomplete-trigger"]').click();
    await page.getByRole('searchbox', { name: searchLabel }).fill(option);
    await page.getByRole('option', { name: option, exact: true }).click();
    const popover = page.locator('[data-slot="autocomplete-popover"]');
    for (let i = 0; i < 3 && (await popover.isVisible()); i++) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    }
    await popover.waitFor({ state: 'hidden', timeout: 5000 });
  };
  const openSettings = async () => {
    await openOk('/profiles#where-to-watch');
    await section().getByRole('heading', { name: 'Where you watch', exact: true }).waitFor({ timeout: 15000 });
    await btn('Clear').waitFor({ timeout: 20000 });
  };
  const clearSettings = async () => {
    await openSettings();
    await withAction(['"region":null', '"providerIds":[]'], () => btn('Clear').click());
    await page.getByText('Cleared your country and services.', { exact: true }).first().waitFor({ timeout: 15000 });
  };
  // HeroUI's switch input is visually hidden: click its label text, as a user would.
  const flip = () => page.getByText('On my services', { exact: true }).click();
  const switchIs = (on) =>
    page.waitForFunction((want) => document.querySelector('input[role="switch"]')?.checked === want, on, { timeout: 15000 });

  try {
    await test('where-to-watch: settings save a country and a service, and persist', async () => {
      await openSettings();
      // Locally there is no x-vercel-ip-country header, so nothing is suggested; the seed starts with no prefs.
      if (await section().getByText(/^Suggested from your location/).count()) throw new Error('a country was suggested');
      const start = (await value('Country').textContent())?.trim();
      if (start !== 'Choose a country') throw new Error(`the country starts as "${start}"`);
      await pick('Country', 'Search countries', 'United Kingdom');
      await value('Country').filter({ hasText: 'United Kingdom' }).waitFor({ timeout: 5000 });
      // The services field stays disabled until the new country's list has loaded.
      await field('Services').locator('[data-slot="autocomplete-trigger"]:not([data-disabled])').waitFor({ timeout: 20000 });
      await pick('Services', 'Search services', 'Netflix');
      await tags().getByText('Netflix', { exact: true }).waitFor({ timeout: 5000 });
      await withAction(['"region":"GB"', '"providerIds"'], () => btn('Save country and services').click());
      await page.getByText('Saved your country and services.', { exact: true }).first().waitFor({ timeout: 15000 });

      await page.reload({ waitUntil: 'load' });
      await value('Country').filter({ hasText: 'United Kingdom' }).waitFor({ timeout: 20000 });
      await tags().getByText('Netflix', { exact: true }).waitFor({ timeout: 20000 });
      const services = (await value('Services').textContent())?.trim();
      if (services !== '1 service') throw new Error(`services read "${services}" after reload`);
      if (await section().locator('img[src=""]').count()) throw new Error('an <img src=""> in the settings');
      return 'United Kingdom + Netflix saved and still there after reload';
    });

    await test('where-to-watch: the detail page reads the saved country', async () => {
      await openOk(MOVIE);
      await providers().getByText(/^Country: United Kingdom/).waitFor({ timeout: 20000 });
      await providers().getByRole('link', { name: 'Change', exact: true }).waitFor({ timeout: 5000 });
      if (!(await providers().getByText('Data by JustWatch', { exact: true }).count())) throw new Error('no JustWatch credit');
      const rows = {
        yours: await providers().getByText('Yours', { exact: true }).count(),
        notOnYours: await providers().getByText('Not on your services.', { exact: true }).count(),
        noData: await providers().getByText('No streaming information for this country yet.', { exact: true }).count(),
      };
      if (rows.yours + rows.notOnYours + rows.noData !== 1) throw new Error(`rows ${JSON.stringify(rows)}`);
      return `Country: United Kingdom, ${Object.keys(rows).find((k) => rows[k])}`;
    });

    await test("where-to-watch: the genre switch narrows to the user's services and back", async () => {
      await openOk(GENRE);
      await page.locator('h4.truncate').first().waitFor({ timeout: 20000 });
      const bareFirst = await page.locator('h4.truncate').first().textContent();
      await toggle().waitFor({ state: 'attached', timeout: 20000 });
      if (await toggle().isChecked()) throw new Error('the switch starts on');
      await flip();
      await page.waitForURL(
        (u) => u.pathname === GENRE && u.searchParams.get('services') === 'mine' && !u.searchParams.has('page'),
        { timeout: 15000 },
      );
      await switchIs(true);
      await page
        .locator('h4.truncate')
        .first()
        .or(page.getByText('No titles match these filters.', { exact: true }))
        .waitFor({ timeout: 20000 });
      await flip();
      await page.waitForURL((u) => u.pathname === GENRE && u.search === '', { timeout: 15000 });
      await switchIs(false);

      // A visitor without the session sees the bare page for the same link.
      const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
      try {
        const p = await ctx.newPage();
        await p.goto(base + GENRE + '?services=mine', { waitUntil: 'load' });
        await p.locator('h4.truncate').first().waitFor({ timeout: 20000 });
        await p.waitForTimeout(1500);
        if (await p.locator('[data-filter="services"]').count()) throw new Error('signed out: services wrapper rendered');
        const first = await p.locator('h4.truncate').first().textContent();
        if (first !== bareFirst) throw new Error(`signed out first card "${first}", bare page "${bareFirst}"`);
      } finally {
        await ctx.close();
      }
      return `on -> ?services=mine (no page), off -> bare; signed out the link shows "${bareFirst}" first`;
    });

    await test("where-to-watch: the Watchlist filter keeps the titles on the user's services", async () => {
      await openOk(MOVIE);
      const add = btn('Add to watchlist');
      await add.or(btn('Remove from watchlist')).waitFor({ timeout: 15000 });
      if (await add.count()) {
        await withAction(['634649', '"status"'], () => add.click());
        addedToWatchlist = true;
        await btn('Remove from watchlist').waitFor({ timeout: 15000 });
      }
      await openOk('/watchlist');
      await toggle().waitFor({ state: 'attached', timeout: 20000 });
      if (await toggle().isChecked()) throw new Error('the switch starts on');
      await flip();
      await page.waitForURL((u) => u.pathname === '/watchlist' && u.searchParams.get('services') === 'mine', { timeout: 15000 });
      const summary = page.getByText(SUMMARY).first();
      await summary.waitFor({ timeout: 30000 });
      const text = (await summary.textContent()).trim();
      if (Number(text.match(/^\d+/)[0]) === 0) {
        await page.getByText('None of your watchlist titles are on your services.', { exact: true }).waitFor({ timeout: 5000 });
      } else if (!(await page.getByRole('img', { name: /^On your services: / }).count())) {
        throw new Error(`"${text}" but no card has a services badge`);
      }
      await flip();
      await page.waitForURL((u) => u.pathname === '/watchlist' && u.search === '', { timeout: 15000 });
      return `on -> "${text}"; off -> /watchlist`;
    });

    await test('where-to-watch: clearing the settings brings back the defaults', async () => {
      await clearSettings();
      await openOk(GENRE);
      await page.getByRole('link', { name: 'Choose your services', exact: true }).waitFor({ timeout: 20000 });
      await openOk(MOVIE);
      await providers().getByText(/^Country: United States/).waitFor({ timeout: 20000 });
      await providers().getByRole('link', { name: 'Set your country', exact: true }).waitFor({ timeout: 5000 });
      return 'genre: "Choose your services"; detail: "Country: United States · Set your country"';
    });
  } finally {
    // Leave the seeded user as the seed made it, even when a check failed midway.
    try { await clearSettings(); } catch { /* best effort */ }
    if (addedToWatchlist) {
      try {
        await openOk(MOVIE);
        const remove = btn('Remove from watchlist');
        await remove.or(btn('Add to watchlist')).waitFor({ timeout: 15000 });
        if (await remove.count()) await withAction(['634649', '"status"'], () => remove.click());
      } catch { /* best effort */ }
    }
  }
}
