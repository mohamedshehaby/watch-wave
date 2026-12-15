// The public profile, signed in: turn "Share a public profile" on at /profiles#public-profile, open the link
// in a fresh signed-out context (name heading, counts or the empty line, no owner note, noindex), see the
// owner note as the owner, turn it off (the link is a 404). Writes only through the UI and turns the profile
// off in `finally`. Needs migration 20261215120000_public_profile. The seeded library changes between runs,
// so the page's structure is asserted, never its titles.
const PROFILE_PATH = /^\/u\/[A-Za-z0-9_-]{43}$/;
const LABEL = 'Share a public profile';

export default async function publicProfileChecks({ page, base, test }) {
  const T = 20000;
  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async () => {
    // No #hash: from /profiles#public-profile a hash goto is a same-document navigation with no response.
    let res = await page.goto(base + '/profiles', { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + '/profiles', { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`/profiles returned ${res.status()}`);
    await toggle().waitFor({ timeout: T });
  };
  const toggle = () => page.getByRole('switch', { name: LABEL });
  const field = () => page.getByLabel('Profile link', { exact: true });
  const press = () => page.getByText(LABEL, { exact: true }).click();
  const link = async () => {
    const value = await field().inputValue();
    const u = new URL(value);
    if (u.origin !== new URL(base).origin || !PROFILE_PATH.test(u.pathname) || u.search || u.hash) {
      throw new Error('the profile link is not <origin>/u/<43 characters>');
    }
    return value;
  };
  const turnOff = async () => {
    await press();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByText('Turn off your public profile?', { exact: true }).waitFor({ timeout: 5000 });
    // The switch is optimistic: wait for the server action's own answer before anyone opens the dead link.
    const saved = page.waitForResponse((r) => r.request().method() === 'POST' && 'next-action' in r.request().headers(), { timeout: T });
    saved.catch(() => {});
    await dialog.getByRole('button', { name: 'Turn off', exact: true }).click();
    await saved;
    await field().waitFor({ state: 'detached', timeout: T });
  };
  // A fresh browser context: no cookies, so the page must answer to the link alone. The link is never printed.
  const visit = async (url, fn) => {
    const context = await page.context().browser().newContext();
    try {
      const other = await context.newPage();
      const res = await other.goto(url, { waitUntil: 'load' });
      return await fn(other, res);
    } finally {
      await context.close();
    }
  };

  let current = null;
  try {
    await test('public profile: on shows a link that anyone can open, signed out, without the owner note', async () => {
      await open();
      // An aborted run may have left it on.
      if (await toggle().isChecked()) await turnOff();
      if (await field().count()) throw new Error('a link is shown while the profile is off');
      await page.getByText('Never your email, notes, lists or watchlist.', { exact: false }).waitFor({ timeout: 5000 });

      await press();
      await field().waitFor({ timeout: T });
      current = await link();
      if (!(await toggle().isChecked())) throw new Error('switch is off after turning the profile on');

      const detail = await visit(current, async (other, res) => {
        if (res.status() !== 200) throw new Error(`the profile answered ${res.status()} signed out`);
        const h = res.headers();
        if (!/noindex/.test(h['x-robots-tag'] || '')) throw new Error('no noindex header');
        if (h['referrer-policy'] !== 'no-referrer') throw new Error('no no-referrer header');
        const h1 = (await other.locator('h1').first().textContent())?.trim() || '';
        if (!h1.startsWith('Picks by ') || h1 === 'Picks by') throw new Error(`h1 is "${h1}"`);
        if (!(await other.locator('h1 bdi').count())) throw new Error('the name is not in a <bdi>');
        if (await other.getByText('This is your public profile.', { exact: false }).count()) throw new Error('a signed-out visitor sees the owner note');
        // An email would carry an @; no visible text on the page does (scripts are not text, so innerText).
        if (await other.locator('body').evaluate((el) => el.innerText.includes('@'))) throw new Error('an @ (an email?) is in the page text');
        const tiles = await other.locator('[data-stat]').count();
        const empty = await other.getByText('Nothing here yet.', { exact: true }).count();
        if (tiles !== 4 && !(tiles === 0 && empty === 1)) throw new Error(`${tiles} tiles, ${empty} empty line(s)`);
        const sections = await other.locator('[data-profile-section]').evaluateAll((els) => els.map((e) => e.getAttribute('data-profile-section')));
        await other.getByText('A profile on Watch Wave', { exact: true }).waitFor({ timeout: 5000 });
        return tiles ? `4 tiles, sections [${sections.join(', ')}]` : 'empty library line';
      });

      await open();
      if ((await link()) !== current) throw new Error('the link changed after a reload');
      return `signed out 200, noindex, no-referrer, heading with <bdi>, ${detail}; link kept after reload`;
    });

    await test('public profile: the owner sees the note pointing to the account page', async () => {
      if (!current) throw new Error('no profile link from the previous check');
      const res = await page.goto(current, { waitUntil: 'load' });
      if (res.status() !== 200) throw new Error(`the profile answered ${res.status()} to its owner`);
      const note = page.getByRole('link', { name: 'Turn it off on your account page', exact: true });
      await note.waitFor({ timeout: 5000 });
      const href = await note.getAttribute('href');
      if (href !== '/profiles#public-profile') throw new Error(`the owner note links to ${href}`);
      return 'owner note -> /profiles#public-profile';
    });

    await test('public profile: turning it off makes the link a 404 and stays off after a reload', async () => {
      if (!current) throw new Error('no profile link from the previous check');
      await open();
      await press();
      const dialog = page.getByRole('alertdialog');
      await dialog.getByText('Turn off your public profile?', { exact: true }).waitFor({ timeout: 5000 });
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      if (!(await toggle().isChecked())) throw new Error('Cancel turned the profile off');
      await turnOff();
      const dead = await visit(current, async (_other, res) => res.status());
      if (dead !== 404) throw new Error(`the link answered ${dead} after turning the profile off`);
      await open();
      if (await toggle().isChecked()) throw new Error('the profile is on again after a reload');
      if (await field().count()) throw new Error('a link is shown after a reload');
      current = null;
      return 'Cancel keeps it, Turn off -> 404, off after reload';
    });
  } finally {
    try {
      await open();
      if (await toggle().isChecked()) await turnOff();
    } catch {
      console.warn('public profile: cleanup could not turn the profile off');
    }
  }
}
