// Seen marks on browse cards, signed in. /movies/634649 belongs to a collection, so its own page has a
// browse grid (#collection) containing its card: one page shows the write, the mark and the "N of M" line.
export default async function seenMarksChecks({ page, base, test }) {
  const ID = '634649';
  const MOVIE = `/movies/${ID}`;
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const card = () => page.locator(`#collection a[href="${MOVIE}"]`).first();
  const mark = () => page.locator('#collection div.group', { has: page.locator(`a[href="${MOVIE}"]`) }).locator('[data-seen-mark]');

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    return res;
  };
  // Wait for the setWatchStatus POST itself, then for the buttons to leave their pending state.
  const clickAndSettle = async (loc) => {
    const posted = page.waitForResponse(
      (r) => {
        const q = r.request();
        const body = q.postData() || '';
        return q.method() === 'POST' && 'next-action' in q.headers() && body.includes(ID) && body.includes('"status"');
      },
      { timeout: 15000 },
    );
    posted.catch(() => {});
    await loc.click();
    await posted;
    await page.waitForFunction(() => !document.querySelector('button[aria-disabled="true"]'), null, { timeout: 15000 });
  };
  const reset = async () => {
    await open(MOVIE);
    await btn('Add to watchlist').or(btn('Remove from watchlist')).waitFor({ timeout: 15000 });
    for (const name of ['Remove from watchlist', 'Mark as unwatched']) {
      if (await btn(name).count()) await clickAndSettle(btn(name));
    }
    await btn('Add to watchlist').waitFor({ timeout: 15000 });
    await btn('Mark as watched').waitFor({ timeout: 15000 });
  };
  // The line is hidden at 0 watched, so absence is a count of 0; `settle` gives the keys read time to answer.
  const progress = async ({ settle = false } = {}) => {
    if (settle) await page.waitForTimeout(2000);
    const line = page.locator('[data-collection-progress]');
    if (!(await line.count())) return { text: '(no line: 0 watched)', watched: 0 };
    const text = (await line.textContent({ timeout: 15000 })).trim();
    const m = text.match(/^You have watched (\d+) of (\d+)\.$/);
    if (!m) throw new Error(`collection line is "${text}"`);
    return { text, watched: Number(m[1]), total: Number(m[2]) };
  };

  try {
    await reset();

    await test('SM1: unmarked title has no mark; the collection line counts it out', async () => {
      await card().waitFor({ timeout: 15000 });
      const before = await progress({ settle: true });
      if (await mark().count()) throw new Error('a mark on a title with no status');
      if ((await card().getAttribute('aria-labelledby')) !== null) throw new Error('unmarked card link has aria-labelledby');
      return before.text;
    });

    await test('SM2: Mark as watched puts "Watched" on its card without a reload, and the line counts it', async () => {
      const before = await progress({ settle: true });
      await clickAndSettle(btn('Mark as watched'));
      await page.locator('#collection [data-seen-mark="watched"]').first().waitFor({ timeout: 15000 });
      if ((await mark().getAttribute('data-seen-mark')) !== 'watched') throw new Error('the marked card is not this movie');
      if ((await mark().getAttribute('aria-label')) !== 'Watched') throw new Error('mark has no "Watched" text alternative');
      const title = await card().getAttribute('aria-label');
      await page.locator('#collection').getByRole('link', { name: `${title} Watched`, exact: true }).waitFor({ timeout: 15000 });
      await page.locator('[data-collection-progress]').waitFor({ timeout: 15000 });
      const after = await progress();
      if (after.watched !== before.watched + 1) throw new Error(`line went from "${before.text}" to "${after.text}"`);
      return `link "${title} Watched"; ${after.text}`;
    });

    await test('SM3: the mark survives a reload and moves no card', async () => {
      await open(MOVIE);
      await card().waitFor({ timeout: 15000 });
      // Measured inside #collection: signed-in sections above it (the note, the hero controls) arrive late
      // and move the whole grid down the page, which is not the mark's doing.
      const box = () => card().evaluate((el) => {
        const [c, g] = [el.getBoundingClientRect(), el.closest('#collection').getBoundingClientRect()];
        return JSON.stringify([c.x - g.x, c.y - g.y, c.width, c.height]);
      });
      const boxBefore = await box();
      await page.locator('#collection [data-seen-mark="watched"]').first().waitFor({ timeout: 15000 });
      const boxAfter = await box();
      if (boxBefore !== boxAfter) throw new Error(`the card moved in its grid when its mark arrived: ${boxBefore} -> ${boxAfter}`);
      return 'mark back after reload; card box in its grid unchanged';
    });

    await test('SM4: Add to watchlist turns it into "On your watchlist"', async () => {
      await clickAndSettle(btn('Add to watchlist'));
      await page.locator('#collection [data-seen-mark="watchlist"]').first().waitFor({ timeout: 15000 });
      if ((await mark().getAttribute('aria-label')) !== 'On your watchlist') throw new Error('wrong text alternative');
      return 'bookmark mark, "On your watchlist"';
    });

    await test('SM5: /watchlist cards carry no seen mark', async () => {
      await open('/watchlist');
      await page.locator(`a[href="${MOVIE}"]`).first().waitFor({ timeout: 15000 });
      await page.waitForTimeout(1500);
      const n = await page.locator('[data-seen-mark]').count();
      if (n) throw new Error(`${n} seen marks on /watchlist`);
      return 'the movie is listed, 0 marks';
    });
  } finally {
    // Leave the seeded user clean even when a check failed midway.
    try { await reset(); } catch { /* best effort */ }
  }
}
