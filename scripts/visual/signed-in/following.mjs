// Follow people, signed in: the person-hero Follow button, the avatar menu entry and /following.
// Feed titles and dates are live TMDB data, so the feed is checked for structure only. Follows Brad Pitt
// (287) and unfollows him in `finally`, even when a check failed; no extra sign-in or sign-up.
const PERSON = 287;
const NAME = 'Brad Pitt';
const PERSON_PATH = `/people/${PERSON}`;
const FOLLOW = `Follow ${NAME}`;
const UNFOLLOW = `Following ${NAME}. Unfollow`;
const EMPTY = 'Nothing new or coming up from the people you follow.';
const FAILED = 'Could not load new releases right now.';
const ORDER = ['Recently released', 'Coming soon'];
const TITLE = /^\/(movies|series)\/\d+$/;

export default async function following({ page, base, test }) {
  const T = 20000;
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
  const button = (name) => page.getByRole('button', { name, exact: true });
  // Either state of the hero control, once its query has loaded.
  const heroState = async () => {
    const either = page.getByRole('button', { name: new RegExp(`^(${FOLLOW}|${UNFOLLOW.replace('.', '\\.')})$`) });
    await either.first().waitFor({ timeout: T });
    return (await button(UNFOLLOW).count()) > 0;
  };
  // Arm the wait for the setFollow POST (next-action; its body carries the id and the new state), then act.
  const withFollow = async (follow, action) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && !!q.headers()['next-action'] && body.includes(`"personId":${PERSON}`) && body.includes(`"follow":${follow}`);
    }, { timeout: 15000 });
    done.catch(() => {}); // avoid an unhandled rejection if action() throws first
    await action();
    const res = await done;
    if (res.status() !== 200) throw new Error(`setFollow(${follow}) answered ${res.status()}`);
  };
  const avatar = () =>
    page.locator('nav button').filter({ has: page.locator('img[alt="E2E Tester"], :text-is("ET")') }).first();
  const title = () => page.getByRole('heading', { level: 1, name: 'Following', exact: true });
  const row = () => page.locator('li').filter({ has: page.locator(`a[href="${PERSON_PATH}"]`) });

  try {
    await test('following: Follow on the person hero, and it survives a reload', async () => {
      await open(PERSON_PATH);
      // A leftover follow from an aborted run: start from "not following".
      if (await heroState()) {
        await withFollow(false, () => button(UNFOLLOW).click());
        await button(FOLLOW).waitFor({ timeout: 10000 });
      }
      const follow = button(FOLLOW);
      if (await follow.getAttribute('aria-pressed')) throw new Error('Follow sets aria-pressed');
      await withFollow(true, () => follow.click());
      await button(UNFOLLOW).waitFor({ timeout: 10000 });
      await open(PERSON_PATH);
      if (!(await heroState())) throw new Error('not following after a reload');
      return `"${FOLLOW}" -> "${UNFOLLOW}", kept after a reload`;
    });

    await test('following: the avatar menu opens /following client-side', async () => {
      await open('/');
      await avatar().click();
      const item = page.getByRole('menuitem', { name: 'Following', exact: true });
      await item.waitFor({ timeout: 5000 });
      await page.evaluate(() => { window.__marker = 'alive'; });
      await item.click();
      await page.waitForURL((u) => u.pathname === '/following', { timeout: T });
      await title().waitFor({ timeout: T });
      if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('Following did a full page load');
      return 'menu item present, -> /following without a reload';
    });

    await test('following: feed sections or the empty line, rows link to titles; the person is listed', async () => {
      await open('/following');
      await title().waitFor({ timeout: T });
      const list = page.getByRole('heading', { level: 2, name: /^People you follow \(\d+\)$/ });
      await list.waitFor({ timeout: T });
      // The feed streams in behind a skeleton: wait for one of its three outcomes.
      const sections = page.locator('[data-following-section]');
      await page.waitForFunction(
        ([empty, failed]) =>
          document.querySelector('[data-following-section]') ||
          [...document.querySelectorAll('p')].some((p) => p.textContent === empty || p.textContent === failed),
        [EMPTY, FAILED],
        { timeout: T },
      );
      if (await page.getByText(FAILED, { exact: true }).count()) throw new Error('the feed could not load (TMDB)');
      const n = await sections.count();
      const empty = await page.getByText(EMPTY, { exact: true }).count();
      if (n > 0 && empty) throw new Error('sections and the empty line both rendered');
      const names = await sections.locator('h2').allTextContents();
      if (names.join('|') !== ORDER.filter((o) => names.includes(o)).join('|')) {
        throw new Error(`unexpected section headings or order: ${names.join(', ')}`);
      }
      const hrefs = await sections.locator('li a[href]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      const off = hrefs.filter((h) => !TITLE.test(h || ''));
      if (off.length) throw new Error(`row link(s) not to a title page: ${off.slice(0, 3).join(', ')}`);
      if (n > 0 && hrefs.length < n) throw new Error(`${n} section(s) but only ${hrefs.length} row(s)`);
      if ((await row().count()) !== 1) throw new Error(`${NAME} is not listed once under People you follow`);
      await row().getByRole('button', { name: UNFOLLOW, exact: true }).waitFor({ timeout: 5000 });
      return `${n ? `${n} section(s) [${names.join(', ')}], ${hrefs.length} row(s)` : 'empty line'}; ${NAME} listed`;
    });

    await test('following: unfollowing from the list keeps the row until the next visit', async () => {
      await withFollow(false, () => row().getByRole('button', { name: UNFOLLOW, exact: true }).click());
      await row().getByRole('button', { name: FOLLOW, exact: true }).waitFor({ timeout: 10000 });
      await page.waitForTimeout(1000); // no router refresh in the list: the row must still be here
      if ((await row().count()) !== 1) throw new Error('the row left right after unfollowing');
      await open('/following');
      await title().waitFor({ timeout: T });
      await page.waitForTimeout(1000);
      if (await row().count()) throw new Error(`${NAME} still listed after a reload`);
      await open(PERSON_PATH);
      if (await heroState()) throw new Error('the hero still says Following');
      return 'row kept with "Follow", gone after a reload; hero says Follow';
    });
  } finally {
    // Leave the account as found, whatever failed above.
    // Best effort: a cleanup error is logged and must not replace the real failure.
    try {
      await open(PERSON_PATH);
      if (await heroState()) {
        await withFollow(false, () => button(UNFOLLOW).click());
        await button(FOLLOW).waitFor({ timeout: 10000 });
      }
    } catch (e) {
      console.warn(`following: cleanup failed: ${e?.message ?? e}`);
    }
  }
}
