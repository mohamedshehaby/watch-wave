// Hero rating popover checks for the seeded user. Selectors mirror src/features/ratings/*.
// The RTL tests stub @heroui/react, so this is the only coverage of the real popover.
const MOVIE = '/movies/969681';
const SERIES = '/series/51025';

export default async function ratings({ page, base, test }) {
  const unrated = () => page.getByRole('button', { name: 'Rate this title', exact: true });
  const rated = (n) => page.getByRole('button', { name: `Your rating: ${n} out of 10. Change rating`, exact: true });
  const anyTrigger = () => page.getByRole('button', { name: /^(Rate this title|Your rating: \d+ out of 10\. Change rating)$/ });
  const dialog = () => page.getByRole('dialog', { name: 'Your rating', exact: true });
  const star = (n) => dialog().getByRole('button', { name: `Rate ${n} out of 10`, exact: true });

  const load = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    // A suspended Neon compute can answer the first query with 500 while it wakes; retry once.
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
    await anyTrigger().first().waitFor({ timeout: 10000 });
  };
  const open = async (trigger) => {
    await trigger.click();
    await dialog().waitFor({ timeout: 5000 });
  };
  // Run `action`, wait for the setRating POST for this id and value (getTitleState/getCurrentUser POSTs do not carry "value").
  const withWrite = async (id, value, action) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && !!q.headers()['next-action'] && body.includes(`"tmdbId":${id}`) && body.includes(`"value":${value}`);
    }, { timeout: 15000 });
    done.catch(() => {}); // avoid an unhandled rejection if action() throws first
    await action();
    await done;
  };
  const clearIfRated = async () => {
    if (await unrated().count()) return;
    await open(anyTrigger().first());
    await withWrite(page.url().includes('/movies/') ? 969681 : 51025, null, () => dialog().getByRole('button', { name: 'Clear rating', exact: true }).click());
    await unrated().waitFor({ timeout: 10000 });
  };
  const expectRated = async (n, when) => {
    try {
      await rated(n).waitFor({ timeout: 10000 });
    } catch {
      const got = await anyTrigger().first().getAttribute('aria-label').catch(() => null);
      throw new Error(`${when}: trigger is "${got}", want rating ${n}`);
    }
  };

  try {
    await test('ratings: hero shows the "Rate this title" button', async () => {
      await load(MOVIE);
      await clearIfRated();
      await unrated().waitFor({ state: 'visible', timeout: 10000 });
      // HeroUI's button.css shrinks svgs to 16px at >=640px; the share icon beside it is 20px.
      const size = async (loc) => {
        const b = await loc.locator('svg').first().boundingBox();
        if (!b) throw new Error('icon has no bounding box');
        return [Math.round(b.width), Math.round(b.height)];
      };
      const star = await size(unrated());
      const share = await size(page.getByRole('button', { name: 'Share', exact: true }));
      if (star.join('x') !== '20x20' || star.join('x') !== share.join('x')) {
        throw new Error(`star icon ${star.join('x')}, share icon ${share.join('x')}, want both 20x20`);
      }
      return `star icon ${star.join('x')} matches share icon`;
    });

    await test('ratings: keyboard opens a dialog with 10 stars', async () => {
      await unrated().focus();
      await page.keyboard.press('Enter');
      await dialog().waitFor({ timeout: 5000 });
      const n = await dialog().getByRole('button', { name: /^Rate \d+ out of 10$/ }).count();
      if (n !== 10) throw new Error(`${n} star buttons, want 10`);
      return '10 stars';
    });

    await test('ratings: Tab to 8 and Enter saves, closes, refocuses the trigger', async () => {
      let found = false;
      for (let i = 0; i < 12 && !found; i++) {
        await page.keyboard.press('Tab');
        found = (await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'Rate 8 out of 10';
      }
      if (!found) throw new Error('never reached "Rate 8 out of 10" in 12 Tab presses');
      await withWrite(969681, 8, () => page.keyboard.press('Enter'));
      await dialog().waitFor({ state: 'hidden', timeout: 5000 });
      await expectRated(8, 'after Enter');
      const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
      if (label !== 'Your rating: 8 out of 10. Change rating') throw new Error(`focus is on "${label}", not the trigger`);
      return 'saved 8, dialog closed, trigger focused';
    });

    await test('ratings: rating survives a reload', async () => {
      await load(MOVIE);
      await expectRated(8, 'after reload');
      return 'still 8';
    });

    await test('ratings: Escape closes the popover and keeps the rating', async () => {
      await open(rated(8));
      await page.keyboard.press('Escape');
      await dialog().waitFor({ state: 'hidden', timeout: 5000 });
      await expectRated(8, 'after Escape');
      const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
      if (label !== 'Your rating: 8 out of 10. Change rating') throw new Error(`focus is on "${label}", not the trigger`);
      return 'Escape closed it, still 8, focus back on trigger';
    });

    await test('ratings: changing the rating updates it', async () => {
      await open(rated(8));
      await withWrite(969681, 3, () => star(3).click());
      await dialog().waitFor({ state: 'hidden', timeout: 5000 });
      await expectRated(3, 'after click');
      await load(MOVIE);
      await expectRated(3, 'after reload');
      return '8 -> 3, persisted';
    });

    await test('ratings: popover fits a 390px viewport', { width: 390, height: 844 }, async () => {
      await load(MOVIE);
      await open(rated(3));
      const box = await dialog().boundingBox();
      if (!box) throw new Error('dialog has no bounding box');
      if (box.x < 0 || box.x + box.width > 390) throw new Error(`dialog spans x=${box.x}..${box.x + box.width}`);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      if (sw > 390) throw new Error(`scrollWidth ${sw} > 390`);
      await page.keyboard.press('Escape');
      return `dialog x=${Math.round(box.x)} w=${Math.round(box.width)}, scrollWidth ${sw}`;
    });

    await test('ratings: Clear rating removes it', async () => {
      await load(MOVIE);
      await open(rated(3));
      await withWrite(969681, null, () => dialog().getByRole('button', { name: 'Clear rating', exact: true }).click());
      await unrated().waitFor({ timeout: 10000 });
      await load(MOVIE);
      await unrated().waitFor({ timeout: 10000 });
      return 'cleared, still cleared after reload';
    });

    await test('ratings: series can be rated 10 by click', async () => {
      await load(SERIES);
      await clearIfRated();
      await open(unrated());
      await withWrite(51025, 10, () => star(10).click());
      await dialog().waitFor({ state: 'hidden', timeout: 5000 });
      await load(SERIES);
      await expectRated(10, 'after reload');
      return 'series 10 persisted';
    });
  } finally {
    // Leave no rows behind, even when a check above failed.
    for (const path of [MOVIE, SERIES]) {
      try {
        await load(path);
        await clearIfRated();
      } catch (e) {
        console.log(`ratings cleanup ${path}: ${e.message}`);
      }
    }
  }
}
