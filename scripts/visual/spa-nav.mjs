// Proves HeroUI <Link href> / MenuItem href navigate client-side (no document load).
// A marker is planted on window; a full document load wipes it.
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:3100';
const b = await chromium.launch();
const results = [];

async function check(name, from, act) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await c.newPage();
  let documentLoads = 0;
  p.on('load', () => { documentLoads++; });
  await p.goto(base + from, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1500);
  const loadsAfterFirstPaint = documentLoads;
  await p.evaluate(() => { window.__spaMarker = 'alive'; });
  let target = '';
  try {
    target = await act(p);
    await p.waitForTimeout(1500);
  } catch (e) {
    results.push({ name, status: 'FAIL', detail: 'action failed: ' + e.message });
    await c.close();
    return;
  }
  const marker = await p.evaluate(() => window.__spaMarker || null);
  const url = new URL(p.url());
  const extraLoads = documentLoads - loadsAfterFirstPaint;
  const ok = marker === 'alive' && extraLoads === 0;
  results.push({
    name,
    status: ok ? 'PASS' : 'FAIL',
    detail: `url=${url.pathname}${url.search} marker=${marker} extraDocumentLoads=${extraLoads}${target ? ' via ' + target : ''}`,
  });
  await c.close();
}

await check('navbar brand link -> /', '/movies?list=popular', async (p) => {
  await p.locator('nav a[href="/"]').first().click();
  await p.waitForURL((u) => u.pathname === '/', { timeout: 15000 });
  return 'nav a[href="/"]';
});

await check('dropdown menu item -> /movies?list=top_rated', '/', async (p) => {
  await p.getByRole('button', { name: /^Movies$/ }).click();
  await p.waitForTimeout(700);
  await p.locator('[role="menuitem"]', { hasText: /^Top rated$/ }).first().click();
  await p.waitForURL((u) => u.search.includes('top_rated'), { timeout: 15000 });
  return 'menuitem href';
});

await check('Sign In link -> /auth', '/', async (p) => {
  await p.locator('nav a[href="/auth"]').first().click();
  await p.waitForURL((u) => u.pathname === '/auth', { timeout: 15000 });
  return 'nav a[href="/auth"]';
});

await check('MediaUiList "See All" link', '/', async (p) => {
  const seeAll = p.locator('a', { hasText: /^See All$/ }).first();
  const href = await seeAll.getAttribute('href');
  await seeAll.click();
  await p.waitForURL((u) => (u.pathname + u.search).includes(href.replace(/^\//, '')), { timeout: 15000 });
  return 'See All -> ' + href;
});

await check('dropdown menu item via keyboard (Enter)', '/', async (p) => {
  await p.getByRole('button', { name: /^Tv Shows$/ }).click();
  await p.waitForTimeout(700);
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  await p.waitForURL((u) => u.pathname === '/series', { timeout: 15000 });
  return 'keyboard Enter on menuitem';
});

await b.close();
let failed = 0;
for (const r of results) { if (r.status === 'FAIL') failed++; console.log(`${r.status} ${r.name} -> ${r.detail}`); }
console.log(`\n${results.length - failed}/${results.length} client-side navigation checks passed`);
