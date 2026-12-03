// Home-page personalised rows and the Rated tab. Seeds its own Rating rows through Prisma and removes them again.
// Dev-branch only: the guard below refuses anything but your-library-dev, and the e2e user exists nowhere else.
import { PrismaClient } from '@prisma/client';
import { seedAllowed } from '../seed-guard.mjs';

const ROW = /^Because you liked /;

export default async function homeChecks({ page, base, test }) {
  process.loadEnvFile('.env');
  const guard = seedAllowed(process.env);
  if (!guard.ok) throw new Error(`refusing to seed: ${guard.reason}`);

  // Never log the email.
  const session = await (await page.request.get(base + '/api/auth/session')).json();
  const email = session?.user?.email;
  if (!email) throw new Error('no signed-in session');

  const db = new PrismaClient();
  try {
    const user = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw new Error('signed-in user not found in the database');
    const userId = user.id;
    await db.rating.deleteMany({ where: { userId } });
    // Matrix first, GoT second: GoT is the newest rating, so it should seed row 1.
    await db.rating.create({ data: { userId, mediaType: 'movie', tmdbId: 603, title: 'The Matrix', value: 9 } });
    await db.rating.create({ data: { userId, mediaType: 'tv', tmdbId: 1399, title: 'Game of Thrones', value: 9 } });

    // A waking Neon compute can answer with 500; retry once. "load", never networkidle.
    const open = async (path) => {
      let res = await page.goto(base + path, { waitUntil: 'load' });
      if (res.status() === 500) {
        await page.waitForTimeout(3000);
        res = await page.goto(base + path, { waitUntil: 'load' });
      }
      if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
      return res;
    };
    const h2s = () => page.locator('main h2, h2').evaluateAll((els) => els.map((e) => e.textContent.trim()));
    const home = async () => {
      await open('/');
      await page.getByRole('heading', { level: 2, name: 'Trending This Week', exact: true }).waitFor({ timeout: 20000 });
      await page.locator('h2').filter({ hasText: ROW }).first().waitFor({ timeout: 20000 });
    };
    // cards of the row whose h2 text is `title`: links in the grid that follows the heading
    const rowLinks = (title) =>
      page.evaluate((t) => {
        const h = [...document.querySelectorAll('h2')].find((e) => e.textContent.trim() === t);
        const wrap = h?.parentElement?.parentElement;
        if (!wrap) return null;
        return {
          cards: wrap.querySelectorAll('h4.truncate').length,
          links: [...wrap.querySelectorAll('a[aria-label][href]')].map((a) => [a.getAttribute('href'), a.getAttribute('aria-label')]),
        };
      }, title);

    await test('home: two "Because you liked" rows with four cards each', async () => {
      await home();
      const texts = await h2s();
      for (const t of ['Because you liked The Matrix', 'Because you liked Game of Thrones']) {
        if (!texts.includes(t)) throw new Error(`missing row "${t}" (h2s: ${texts.join(' | ')})`);
        const row = await rowLinks(t);
        if (!row || row.cards !== 4) throw new Error(`"${t}" has ${row?.cards} cards, want 4`);
      }
      return 'both rows present, 4 cards each';
    });

    await test('home: row order', async () => {
      await home();
      const texts = await h2s();
      const cont = texts.findIndex((t) => /continue watching/i.test(t));
      const rows = texts.flatMap((t, i) => (ROW.test(t) ? [i] : []));
      const trending = texts.indexOf('Trending This Week');
      if (!rows.length || trending < 0) throw new Error(`rows ${rows.length}, trending at ${trending}`);
      if (cont >= 0 && cont > Math.min(...rows)) throw new Error('Continue watching is after a Because-you-liked row');
      if (Math.max(...rows) > trending) throw new Error('a Because-you-liked row is after Trending This Week');
      return `continue at ${cont}, rows at ${rows.join(',')}, trending at ${trending}`;
    });

    await test('home: a rated title leaves its row', async () => {
      await home();
      const first = (await h2s()).find((t) => ROW.test(t));
      const row = await rowLinks(first);
      const [href, label] = row.links[0];
      const m = href.match(/^\/(movies|series)\/(\d+)/);
      if (!m) throw new Error(`unexpected card href ${href}`);
      const mediaType = m[1] === 'series' ? 'tv' : 'movie';
      await db.rating.create({ data: { userId, mediaType, tmdbId: Number(m[2]), title: label, value: 5 } });
      try {
        await home();
      const left = await page.locator('h2').filter({ hasText: ROW }).evaluateAll(
        (hs, h) => hs.flatMap((e) => {
          const wrap = e.parentElement?.parentElement;
          return wrap && wrap.querySelector(`a[href="${h}"]`) ? [e.textContent.trim()] : [];
        }),
        href,
      );
        if (left.length) throw new Error(`${href} still listed under: ${left.join(' | ')}`);
      } finally {
        // Later checks count exactly the two seeded ratings.
        await db.rating.deleteMany({ where: { userId, mediaType, tmdbId: Number(m[2]) } });
      }
      return `${href} gone from every row after rating it 5`;
    });

    for (const w of [390, 768, 1440]) {
      await test(`home: no horizontal overflow at ${w}`, { width: w, height: w === 1440 ? 900 : 844 }, async () => {
        await home();
        const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        if (sw > iw) throw new Error(`scrollWidth ${sw} > innerWidth ${iw}`);
        return `scrollWidth ${sw} <= ${iw}`;
      });
    }

    for (const [w, h] of [[390, 844], [1440, 900]]) {
      await test(`library: Rated tab lists the seeded ratings with badges at ${w}`, { width: w, height: h }, async () => {
        await open('/watchlist?tab=rated');
        const tab = page.getByRole('tab', { name: /^Rated\b/ });
        await tab.waitFor({ timeout: 20000 });
        const text = (await tab.textContent()).trim();
        if (!/^Rated\s+2$/.test(text)) throw new Error(`Rated tab reads "${text}"`);
        const badges = page.getByRole('img', { name: 'Your rating: 9 out of 10', exact: true });
        await badges.first().waitFor({ timeout: 20000 });
        const n = await badges.count();
        if (n !== 2) throw new Error(`${n} badges, want 2`);
        const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        if (sw > iw) throw new Error(`scrollWidth ${sw} > innerWidth ${iw}`);
        return `tab "${text}", 2 badges, scrollWidth ${sw} <= ${iw}`;
      });
    }
  } finally {
    try {
      const u = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (u) await db.rating.deleteMany({ where: { userId: u.id } });
    } finally {
      await db.$disconnect();
    }
  }
}
