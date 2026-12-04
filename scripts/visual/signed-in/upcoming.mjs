// Upcoming episodes, signed in. Air dates are live TMDB data, so this asserts structure, never titles or
// dates. Read-only: no writes, no extra sign-in or sign-up (the harness shares one IP's rate-limit budget).
const EPISODE = /^\/series\/\d+\/season\/\d+\/episode\/\d+$/;
const EMPTY = 'Nothing new or upcoming for the series you follow.';
const ORDER = ['Recently aired', 'This week', 'Later'];

export default async function upcomingChecks({ page, base, test }) {
  const T = 20000;
  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    return res;
  };
  const avatar = () =>
    page.locator('nav button').filter({ has: page.locator('img[alt="E2E Tester"], :text-is("ET")') }).first();
  const title = () => page.getByRole('heading', { level: 1, name: 'Upcoming episodes', exact: true });

  await test('upcoming: the avatar menu opens /upcoming client-side', async () => {
    await open('/');
    await avatar().click();
    const item = page.getByRole('menuitem', { name: 'Upcoming', exact: true });
    await item.waitFor({ timeout: 5000 });
    await page.evaluate(() => { window.__marker = 'alive'; });
    await item.click();
    await page.waitForURL((u) => u.pathname === '/upcoming', { timeout: T });
    await title().waitFor({ timeout: T });
    if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('Upcoming did a full page load');
    return 'menu item present, -> /upcoming without a reload';
  });

  await test('upcoming: sections or the empty state, every row links to an episode page', async () => {
    const res = await open('/upcoming');
    if (res.status() !== 200) throw new Error(`/upcoming returned ${res.status()}`);
    await title().waitFor({ timeout: T });
    const sections = page.locator('[data-upcoming-section]');
    const n = await sections.count();
    const empty = await page.getByText(EMPTY, { exact: true }).count();
    if (n === 0 && !empty) throw new Error('neither a section nor the empty state rendered');
    if (n > 0 && empty) throw new Error('sections and the empty state both rendered');
    const names = await sections.locator('h2').allTextContents();
    if (names.join('|') !== ORDER.filter((o) => names.includes(o)).join('|')) {
      throw new Error(`unexpected section headings or order: ${names.join(', ')}`);
    }
    const hrefs = await sections.locator('li a[href]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
    const off = hrefs.filter((h) => !EPISODE.test(h || ''));
    if (off.length) throw new Error(`row link(s) not to an episode page: ${off.slice(0, 3).join(', ')}`);
    if (n > 0 && hrefs.length < n) throw new Error(`${n} section(s) but only ${hrefs.length} row(s)`);
    return n ? `${n} section(s) [${names.join(', ')}], ${hrefs.length} row(s), all episode links` : 'empty state';
  });
}
