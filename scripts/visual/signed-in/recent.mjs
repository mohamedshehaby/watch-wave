// Synced "Recently viewed": a signed-in visit lands in the account's server list, not in localStorage.
const KEY = 'ww:recent:v1';
const ID = '969681';

export default async function recentChecks({ page, base, test }) {
  await test('recently viewed syncs to the account and leaves local storage alone', async () => {
    const sentinel = JSON.stringify([
      {
        mediaType: 'movie', id: 1, title: 'Local Only Sentinel', overview: '',
        posterPath: null, backdropPath: null, rating: 0, releaseDate: '', genres: [],
        viewedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    let before;
    try {
      let res = await page.goto(base + '/', { waitUntil: 'load' });
      // A suspended Neon compute can answer the first query with 500 while it wakes; retry once.
      if (res.status() === 500) {
        await page.waitForTimeout(3000);
        res = await page.goto(base + '/', { waitUntil: 'load' });
      }
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, sentinel]);
      before = await page.evaluate((k) => localStorage.getItem(k), KEY);

      // getCurrentUser is a server action too, so match the record POST by its body (this movie's summary).
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => {
            const q = r.request();
            const body = q.method() === 'POST' && 'next-action' in q.headers() ? q.postData() || '' : '';
            return body.includes(`"id":${ID}`) && body.includes('"mediaType"');
          },
          { timeout: 15000 },
        ).catch(() => { throw new Error(`no record POST for /movies/${ID} within 15s`); }),
        page.goto(base + `/movies/${ID}`, { waitUntil: 'load' }),
      ]);
      // The row can already exist from an earlier run, so the write itself must report success.
      if (response.status() !== 200) throw new Error(`record POST answered ${response.status()}`);
      if (!(await response.text()).includes('"ok":true')) throw new Error('record POST did not answer {"ok":true}');

      await page.goto(base + '/', { waitUntil: 'load' });
      const row = page.getByRole('heading', { name: 'Recently Viewed' }).locator('xpath=../..');
      const link = row.locator(`a[href$="/movies/${ID}"]`).first();
      try {
        await link.waitFor({ state: 'visible', timeout: 10000 });
      } catch {
        throw new Error(`no /movies/${ID} link in the Recently Viewed row`);
      }
      const first = await row.locator('a[href]').first().getAttribute('href');
      if (!first?.endsWith(`/movies/${ID}`)) throw new Error(`first row link is "${first}", want .../movies/${ID}`);
      const sentinels = await page.getByText('Local Only Sentinel').count();
      if (sentinels) throw new Error(`${sentinels} "Local Only Sentinel" element(s) on the page`);
      const after = await page.evaluate((k) => localStorage.getItem(k), KEY);
      if (after !== before) throw new Error(`localStorage changed: ${after}`);
      return `row shows /movies/${ID} first from the server, local storage untouched`;
    } finally {
      await page.evaluate((k) => localStorage.removeItem(k), KEY).catch(() => {});
    }
  });
}
