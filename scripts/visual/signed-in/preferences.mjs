// Preferences, signed in: the /profiles form (the real HeroUI Select, Autocomplete and Switch, which the RTL
// tests stub), the favorite-genres home row and "hide spoilers" on a season page. Live TMDB, so it asserts
// structure, never a title. It makes no sign-in or sign-up and marks no episode (episodes.mjs leaves Game of
// Thrones season 1 unwatched); it writes through the UI and a `finally` deletes the UserPreferences row
// through Prisma. Dev-branch only: the guard refuses anything but your-library-dev. Needs migration
// 20261212120000_user_preferences.
import { PrismaClient } from '@prisma/client';
import { seedAllowed } from '../seed-guard.mjs';

const SEASON = '/series/1399/season/1';
const ROW = 'Movies from your favorite genres';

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
  } finally {
    await reset().catch(() => {});
    await db.$disconnect();
  }
}
