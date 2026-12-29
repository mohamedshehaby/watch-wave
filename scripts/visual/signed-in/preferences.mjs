// Preferences, signed in: the /profiles form (the real HeroUI Select, Autocomplete and Switch, which the RTL
// tests stub), the favorite-genres home row and "hide spoilers" on a season page. Live TMDB, so it asserts
// structure, never a title. It makes no sign-in or sign-up and marks no episode (episodes.mjs leaves Game of
// Thrones season 1 unwatched); it writes through the UI and a `finally` deletes the UserPreferences row
// through Prisma. Dev-branch only: the guard refuses anything but your-library-dev. Needs migrations
// 20261212120000_user_preferences and 20261227130000_new_episode_email.
//
// Last, the new-episode email: the switch saves; the signed unsubscribe link, opened by a signed-out visitor,
// changes nothing until its button is pressed (the link is never printed); the form that was open before
// that, still showing the switch on, saves another field without turning the email back on; and an account
// whose address is not verified gets the switch disabled with the reason (the test clears `emailVerified`
// through Prisma and puts it back in a `finally`; the seed sets it on every run anyway). No email is sent
// by any of it.
import { createHmac } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { seedAllowed } from '../seed-guard.mjs';

const SEASON = '/series/1399/season/1';
const ROW = 'Movies from your favorite genres';
const EMAILS = 'Email me when a new episode airs';

export default async function preferences({ page, base, test }) {
  process.loadEnvFile('.env');
  const guard = seedAllowed(process.env);
  if (!guard.ok) throw new Error(`refusing to touch preferences: ${guard.reason}`);

  // Never log the email.
  const session = await (await page.request.get(base + '/api/auth/session')).json();
  const email = session?.user?.email;
  if (!email) throw new Error('no signed-in session');
  const db = new PrismaClient();
  const reset = () => db.userPreferences.deleteMany({ where: { user: { email } } });

  const section = () => page.locator('section[aria-labelledby="preferences"]');
  const genres = () =>
    section().locator('[data-slot="autocomplete"]').filter({ has: page.getByText('Favorite movie genres', { exact: true }) });
  const selectValue = (filter) => section().locator(`[data-filter="${filter}"] [data-slot="select-value"]`);
  const hide = () => section().getByRole('switch', { name: 'Hide spoilers', exact: true });
  const emails = () => section().getByRole('switch', { name: EMAILS, exact: true });
  const stored = () => db.userPreferences.findFirst({ where: { user: { email } } });

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const openOk = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
  };
  const openForm = async () => {
    await openOk('/profiles#preferences');
    await section().getByRole('button', { name: 'Save preferences', exact: true }).waitFor({ timeout: 20000 });
  };
  // From the form itself, goto() to the same URL and hash is a same-document navigation with no response
  // (openOk would read a null): leave the page first.
  const reopenForm = async () => {
    await page.goto('about:blank');
    await openForm();
  };
  const choose = async (filter, option) => {
    await section().locator(`[data-filter="${filter}"] button`).first().click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  // The first episode card that has a still (the gate blurs it).
  const card = () => page.locator('div.group\\/ep').filter({ has: page.locator('a img') }).first();
  const look = (c) =>
    c.evaluate((el) => ({
      filter: getComputedStyle(el.querySelector('a img')).filter,
      overview: el.querySelector('a p') ? getComputedStyle(el.querySelector('a p')).display : 'absent',
    }));

  try {
    await reset();

    await test('preferences: the form saves every field and shows them again after a reload', async () => {
      await openForm();
      if ((await selectValue('pref-start').textContent())?.trim() !== 'Home') throw new Error('start page does not start as Home');
      if (await hide().isChecked()) throw new Error('hide spoilers starts on');
      await choose('pref-language', 'English');
      await choose('pref-start', 'Watchlist');
      // The Autocomplete: open, search, pick, then close (Escape first clears the search text).
      await genres().locator('[data-slot="autocomplete-trigger"]').click();
      await page.getByRole('searchbox', { name: 'Search genres' }).fill('Action');
      await page.getByRole('option', { name: 'Action', exact: true }).click();
      const popover = page.locator('[data-slot="autocomplete-popover"]');
      for (let i = 0; i < 3 && (await popover.isVisible()); i++) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
      }
      await popover.waitFor({ state: 'hidden', timeout: 5000 });
      // HeroUI's switch input is visually hidden: click its label text, as a user would.
      await section().getByText('Hide spoilers', { exact: true }).click();
      await section().getByRole('button', { name: 'Save preferences', exact: true }).click();
      await page.getByText('Saved your preferences.', { exact: true }).first().waitFor({ timeout: 15000 });

      await page.reload({ waitUntil: 'load' });
      await section().getByRole('button', { name: 'Save preferences', exact: true }).waitFor({ timeout: 20000 });
      const seen = {
        language: (await selectValue('pref-language').textContent())?.trim(),
        start: (await selectValue('pref-start').textContent())?.trim(),
        genres: (await genres().locator('[data-slot="autocomplete-value"]').textContent())?.trim(),
        tag: await section().locator('[data-slot="tag-group-list"]').getByText('Action', { exact: true }).count(),
        hide: await hide().isChecked(),
      };
      const want = { language: 'English', start: 'Watchlist', genres: '1 genre', tag: 1, hide: true };
      if (JSON.stringify(seen) !== JSON.stringify(want)) throw new Error(`after reload: ${JSON.stringify(seen)}`);
      const row = await db.userPreferences.findFirst({ where: { user: { email } } });
      if (row?.startPage !== 'watchlist' || row.language !== 'en' || row.movieGenreIds.length !== 1 || !row.hideSpoilers) {
        throw new Error('the stored row differs from the form');
      }
      return 'English, Watchlist, Action, hide spoilers: saved and still there after reload';
    });

    await test('preferences: the home page has a favorite-genres movie row of four', async () => {
      await openOk('/');
      const heading = page.getByRole('heading', { level: 2, name: ROW, exact: true });
      await heading.waitFor({ timeout: 30000 });
      const cards = await heading.locator('xpath=../..').locator('h4.truncate').count();
      if (cards !== 4) throw new Error(`${cards} cards in the row`);
      if (await page.getByRole('heading', { level: 2, name: 'Series from your favorite genres' }).count()) {
        throw new Error('a series row with no series genres saved');
      }
      return 'one movie row, 4 cards, no series row';
    });

    await test('preferences: an unwatched episode is hidden until Show, on that card only', async () => {
      await openOk(SEASON);
      const show = () => page.getByRole('button', { name: /^Show episode \d+$/ });
      await show().first().waitFor({ timeout: 20000 });
      const gates = await show().count();
      if (gates < 2) throw new Error(`${gates} hidden episodes`);
      const before = await look(card());
      if (!before.filter.includes('blur') || before.overview !== 'none') throw new Error(`hidden card: ${JSON.stringify(before)}`);
      await card().getByRole('button', { name: /^Show episode \d+$/ }).click();
      await page.waitForFunction((n) => document.querySelectorAll('[data-spoiler-gate]').length === n, gates - 1, { timeout: 5000 });
      const after = await look(card());
      if (after.filter.includes('blur') || after.overview === 'none') throw new Error(`revealed card: ${JSON.stringify(after)}`);
      return `${gates} episodes hidden; Show revealed one (${before.filter} -> ${after.filter})`;
    });

    await test('preferences: with hide spoilers off nothing is hidden', async () => {
      await openForm();
      await section().getByText('Hide spoilers', { exact: true }).click();
      await section().getByRole('button', { name: 'Save preferences', exact: true }).click();
      await page.getByText('Saved your preferences.', { exact: true }).first().waitFor({ timeout: 15000 });
      await openOk(SEASON);
      // The watch checkboxes render once the same reads the gate waits for have answered.
      await page.getByRole('checkbox', { name: 'Mark episode 1 as watched' }).waitFor({ timeout: 20000 });
      await page.waitForTimeout(1500);
      if (await page.locator('[data-spoiler-gate]').count()) throw new Error('a gate rendered with the preference off');
      const shown = await look(card());
      if (shown.filter.includes('blur') || shown.overview === 'none') throw new Error(`card: ${JSON.stringify(shown)}`);
      return 'no gate, still and overview shown';
    });

    await test('preferences: the new-episode email switch saves, and its unsubscribe link acts only when its button is pressed', async () => {
      await reopenForm();
      if (await emails().isDisabled()) throw new Error('the switch is disabled for a verified account');
      if (await emails().isChecked()) throw new Error('the switch starts on');
      await section().getByText(EMAILS, { exact: true }).click();
      await section().getByRole('button', { name: 'Save preferences', exact: true }).click();
      await page.getByText('Saved your preferences.', { exact: true }).first().waitFor({ timeout: 15000 });
      await reopenForm();
      if (!(await emails().isChecked())) throw new Error('the switch is off after a reload');
      const before = await stored();
      if (!before?.emailNewEpisodes) throw new Error('the stored row has the email off');

      // The link the email carries (src/lib/unsubscribeLink.ts), opened by someone who is not signed in.
      const user = await db.user.findFirst({ where: { email }, select: { id: true } });
      if (!user || !process.env.NEXTAUTH_SECRET) throw new Error('cannot sign the unsubscribe link');
      const signature = createHmac('sha256', process.env.NEXTAUTH_SECRET).update(`new-episode-email-unsubscribe:${user.id}`).digest('base64url');
      const link = `${base}/unsubscribe?u=${user.id}&s=${signature}`;
      const visitor = await page.context().browser().newContext();
      try {
        const tab = await visitor.newPage();
        const stop = tab.getByRole('button', { name: 'Stop these emails', exact: true });

        // Opening the link is a GET (mail scanners follow links): it shows the button and writes nothing.
        const opened = await tab.goto(link, { waitUntil: 'load' });
        if (opened.status() !== 200) throw new Error(`the link returned ${opened.status()}`);
        await stop.waitFor({ timeout: 15000 });
        if (!(await stored())?.emailNewEpisodes) throw new Error('opening the link turned the email off');

        // A wrong signature: the same page with no button, and still nothing written.
        const forged = await tab.goto(link.slice(0, -1) + (link.endsWith('A') ? 'B' : 'A'), { waitUntil: 'load' });
        if (forged.status() !== 200) throw new Error(`a wrong signature returned ${forged.status()}`);
        await tab.getByText('This link does not work.', { exact: false }).waitFor({ timeout: 15000 });
        if (await stop.count()) throw new Error('a wrong signature got the button');
        if (!(await stored())?.emailNewEpisodes) throw new Error('a wrong signature turned the email off');

        // The button: one POST, and only that column changes.
        await tab.goto(link, { waitUntil: 'load' });
        await stop.click();
        await tab.getByText('You will get no more of these emails.', { exact: false }).waitFor({ timeout: 15000 });
      } finally {
        await visitor.close();
      }
      const after = await stored();
      if (!after || after.emailNewEpisodes) throw new Error('the button left the email on');
      if (after.startPage !== before.startPage || after.language !== before.language || after.movieGenreIds.length !== before.movieGenreIds.length) {
        throw new Error('the button changed another preference');
      }

      // This tab's form was loaded before the unsubscribe and still shows the switch on. Saving another
      // field from it must not write that old value back, and the form then shows what is stored.
      if (!(await emails().isChecked())) throw new Error('the form opened before the unsubscribe no longer shows the switch on');
      await choose('pref-start', 'Upcoming');
      await section().getByRole('button', { name: 'Save preferences', exact: true }).click();
      await page.getByText('Saved your preferences.', { exact: true }).first().waitFor({ timeout: 15000 });
      const resaved = await stored();
      if (resaved?.startPage !== 'upcoming') throw new Error('the form opened before the unsubscribe did not save the start page');
      if (resaved.emailNewEpisodes) throw new Error('a form opened before the unsubscribe turned the email back on by saving another field');
      for (let i = 0; i < 20 && (await emails().isChecked()); i++) await page.waitForTimeout(250);
      if (await emails().isChecked()) throw new Error('the form still shows the switch on after its own save');

      await reopenForm();
      if (await emails().isChecked()) throw new Error('the switch is still on after unsubscribing');
      return 'on after a save and a reload; the link and a forged one wrote nothing; the button turned it off, nothing else; the form opened before that saved another field and left it off';
    });

    await test('preferences: without a verified email the new-episode switch is disabled, with the reason', async () => {
      const reason = () => section().getByText('Verify your email address to turn this on', { exact: false });
      await reopenForm();
      if (await reason().count()) throw new Error('a verified account is told to verify');
      const account = await db.user.findFirst({ where: { email }, select: { emailVerified: true } });
      try {
        await db.user.updateMany({ where: { email }, data: { emailVerified: null } });
        await reopenForm();
        await reason().waitFor({ timeout: 15000 });
        if (!(await emails().isDisabled())) throw new Error('the switch can be used without a verified email');
        if (await emails().isChecked()) throw new Error('the switch is on');
        // The button the reason names is on the page.
        if (!(await page.getByRole('button', { name: 'Resend verification email', exact: true }).count())) {
          throw new Error('no "Resend verification email" button to follow the reason with');
        }
      } finally {
        await db.user.updateMany({ where: { email }, data: { emailVerified: account?.emailVerified ?? new Date() } });
      }
      await reopenForm();
      if (await emails().isDisabled()) throw new Error('the switch stays disabled once the email is verified again');
      return 'disabled and explained while unverified, with the resend button on the page; enabled again after';
    });
  } finally {
    await reset().catch(() => {});
    await db.$disconnect();
  }
}
