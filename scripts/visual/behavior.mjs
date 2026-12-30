// Behaviour smoke tests for the HeroUI v3 migration.
// Usage: node behavior.mjs [baseUrl=http://localhost:3100]
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://localhost:3100';
const results = [];
const browser = await chromium.launch();

async function test(name, viewport, fn) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e)));
  let status = 'PASS';
  let detail = '';
  try {
    detail = (await fn(page)) || '';
  } catch (e) {
    status = 'FAIL';
    detail = String(e && e.message ? e.message : e);
  }
  // 404s for missing images/favicons are pre-existing noise, not app errors.
  const appErrors = consoleErrors.filter((t) => !/Failed to load resource/i.test(t));
  results.push({ name, status, detail, consoleErrors: appErrors });
  await context.close();
}

const D = { width: 1440, height: 900 };
const M = { width: 390, height: 844 };

await test('1. nav "Movies" dropdown opens and lists items with hrefs', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /^Movies$/ }).click();
  await page.waitForTimeout(800);
  const menu = page.locator('[role="menu"]').first();
  if (!(await menu.count())) throw new Error('no [role=menu] after clicking Movies');
  const hrefs = await menu.locator('a[href]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  const expected = ['/movies?list=trending', '/movies?list=now_playing', '/movies?list=popular', '/movies?list=top_rated', '/movies?list=upcoming'];
  const missing = expected.filter((h) => !hrefs.includes(h));
  if (missing.length) throw new Error('missing hrefs: ' + missing.join(', ') + ' (got ' + hrefs.join(', ') + ')');
  return `${hrefs.length} items: ${hrefs.join(', ')}`;
});

await test('2. mobile menu toggle opens the menu at 390px', M, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const toggle = page.locator('nav button[aria-controls="navbar-mobile-menu"]');
  if (!(await toggle.count())) throw new Error('no toggle button found');
  if (!(await page.getByRole('button', { name: /open navigation menu/i }).count()))
    throw new Error('closed toggle is not named "open navigation menu"');
  const before = await page.locator('nav ul').count();
  await toggle.click();
  await page.waitForTimeout(600);
  const menu = page.locator('nav ul[data-open="true"]');
  if (!(await menu.count())) throw new Error('mobile menu not rendered after toggle');
  if (!(await menu.first().isVisible())) throw new Error('mobile menu not visible');
  const brand = menu.locator('a[href="/"]');
  if (!(await brand.count())) throw new Error('mobile menu missing brand link');
  await toggle.click();
  await page.waitForTimeout(400);
  const stillOpen = await page.locator('nav ul[data-open="true"]').count();
  if (stillOpen) throw new Error('mobile menu did not close on second toggle');
  return `menu opened (nav uls before=${before}) and closed again`;
});

await test('3. pagination next -> page=2 and active item is 2', D, async (page) => {
  await page.goto(base + '/movies?list=popular', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const next = page.getByRole('button', { name: /next page button/i });
  if (!(await next.count())) throw new Error('no next control');
  await next.first().click();
  await page.waitForURL(/[?&]page=2/, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const active = page.locator('[aria-current="page"], [aria-current="true"], [data-active="true"]');
  const texts = await active.evaluateAll((els) => els.map((e) => (e.textContent || '').trim()));
  if (!texts.includes('2')) throw new Error('active item is not 2 (got ' + JSON.stringify(texts) + ')');
  return `url=${new URL(page.url()).search} active=${JSON.stringify(texts)}`;
});

await test('4. video item opens a dialog with an iframe; Escape closes it', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const item = page.locator('div[class*="aspect-video"]').first();
  if (!(await item.count())) throw new Error('no video item on the page');
  await item.click();
  await page.waitForTimeout(1200);
  const dialog = page.locator('[role="dialog"]');
  if (!(await dialog.count())) throw new Error('dialog did not open');
  const frames = await dialog.locator('iframe').count();
  if (!frames) throw new Error('dialog has no iframe');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  if (await page.locator('[role="dialog"]').count()) throw new Error('dialog still open after Escape');
  return 'dialog opened with iframe and closed on Escape';
});

await test('5. auth validation messages render for bad email/password', D, async (page) => {
  await page.goto(base + '/auth', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { document.querySelector('form:not([role="search"])').noValidate = true; });
  const inputs = page.locator('form:not([role="search"]) input');
  await inputs.nth(0).fill('bad');
  await inputs.nth(1).fill('x');
  await page.locator('form:not([role="search"]) button[type="submit"]').click();
  await page.waitForTimeout(1200);
  const body = await page.locator('form:not([role="search"])').innerText();
  const wantEmail = 'Email must be a valid email address';
  const wantPassword = 'Password must be at least 8 characters long';
  const missing = [wantEmail, wantPassword].filter((t) => !body.includes(t));
  if (missing.length) throw new Error('missing messages: ' + JSON.stringify(missing) + ' | form text: ' + JSON.stringify(body));
  return 'both zod messages rendered';
});

await test('6. auth toggles between Sign in and Create account forms', D, async (page) => {
  await page.goto(base + '/auth', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const heading = page.locator('h1').first();
  if ((await heading.innerText()).trim() !== 'Sign in') throw new Error('initial heading is not "Sign in"');
  if ((await page.locator('form:not([role="search"]) input').count()) !== 2) throw new Error('login form should have 2 inputs');
  await page.getByRole('button', { name: /^Create account$/ }).click();
  await page.waitForTimeout(700);
  if ((await heading.innerText()).trim() !== 'Create account') throw new Error('heading did not switch to "Create account"');
  if ((await page.locator('form:not([role="search"]) input').count()) !== 3) throw new Error('create form should have 3 inputs');
  await page.getByRole('button', { name: /^Sign in$/ }).click();
  await page.waitForTimeout(700);
  if ((await heading.innerText()).trim() !== 'Sign in') throw new Error('heading did not switch back to "Sign in"');
  return 'toggled Sign in -> Create account -> Sign in';
});

await test('7. mobile menu locks body scroll and closes on Escape', M, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const toggle = page.locator('nav button[aria-controls="navbar-mobile-menu"]');
  const before = await page.evaluate(() => getComputedStyle(document.body).overflowY);
  await toggle.click();
  await page.waitForTimeout(600);
  const expanded = await toggle.getAttribute('aria-expanded');
  const controls = await toggle.getAttribute('aria-controls');
  const locked = await page.evaluate(() => document.body.style.overflow);
  const menuId = await page.locator('nav ul[data-open="true"]').first().getAttribute('id');
  if (expanded !== 'true') throw new Error('aria-expanded not true when open (got ' + expanded + ')');
  if (!controls || controls !== menuId) throw new Error(`aria-controls "${controls}" does not match menu id "${menuId}"`);
  if (locked !== 'hidden') throw new Error('body scroll not locked (overflow=' + locked + ')');
  const label = await page.getByRole('button', { name: /close navigation menu/i }).count();
  if (!label) throw new Error('sr-only label did not switch to "close navigation menu"');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  if (await page.locator('nav ul[data-open="true"]').count()) throw new Error('menu did not close on Escape');
  const after = await page.evaluate(() => document.body.style.overflow);
  if (after === 'hidden') throw new Error('body scroll still locked after close');
  return `aria-expanded/controls ok, body locked then released (was ${before}), Escape closed`;
});

await test('8. disabled "Torrent Search" is inert and out of the tab order', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const torrent = page.locator('a', { hasText: /^Torrent Search$/ }).first();
  const info = await torrent.evaluate((el) => ({
    tabIndex: el.tabIndex,
    ariaDisabled: el.getAttribute('aria-disabled'),
    pointerEvents: getComputedStyle(el).pointerEvents,
    href: el.getAttribute('href'),
  }));
  if (info.tabIndex !== -1) throw new Error('still focusable, tabIndex=' + info.tabIndex);
  if (info.ariaDisabled !== 'true') throw new Error('missing aria-disabled');
  if (info.pointerEvents !== 'none') throw new Error('pointer events not disabled');
  if (info.href !== '#') throw new Error('href changed to ' + info.href + ' (baseline link count depends on it)');
  // Tabbing from the brand must skip it and land on Sign In.
  await page.locator('nav a[href="/"]').first().focus();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      return el ? (el.textContent || '').trim().slice(0, 20) : null;
    });
    if (focused === 'Torrent Search') throw new Error('Tab focused the disabled link');
    if (focused === 'Sign In') return 'inert, aria-disabled, href kept, Tab skips it (reached Sign In)';
  }
  return 'inert, aria-disabled, href kept, Tab never focused it';
});

await test('9. cast card on a movie page navigates client-side to the person page', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const first = page.locator('a[href^="/people/"]').first();
  const href = await first.getAttribute('href');
  await page.evaluate(() => { window.__marker = 'alive'; });
  await first.click();
  await page.waitForURL(`**${href}`);
  const marker = await page.evaluate(() => window.__marker);
  const h1 = await page.locator('h1').first().textContent();
  if (marker !== 'alive' || !h1?.trim()) throw new Error(`marker=${marker} h1=${h1}`);
  return `-> ${href} h1="${h1.trim()}" client-side`;
});

await test('10. person page filmography shows counts, expands, and cards navigate', D, async (page) => {
  await page.goto(base + '/people/287', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const heading = await page.locator('h2', { hasText: /^Movies \(\d+\)$/ }).first().textContent();
  const before = await page.locator('h4.truncate').count();
  const toggle = page.getByRole('button', { name: /^Show all \d+$/ }).first();
  await toggle.click();
  const after = await page.locator('h4.truncate').count();
  if (after <= before) throw new Error(`expand failed ${before} -> ${after}`);
  // MediaCard (task 5, sub-project D) now covers the whole card with a
  // sibling overlay <a>, so the h4 title itself is no longer clickable —
  // the overlay intercepts the pointer event first. Click through the
  // overlay by its accessible name (aria-label = the card's title) instead
  // of the h4 directly; this is the same idiom check 35 uses.
  const firstTitle = await page.locator('h4.truncate').first().textContent();
  if (!firstTitle) throw new Error('first filmography card has no title text');
  await page.getByRole('link', { name: firstTitle }).first().click();
  await page.waitForURL(/\/(movies|series)\/\d+$/);
  return `${heading}; cards ${before} -> ${after}; navigated to ${new URL(page.url()).pathname}`;
});

await test('11. season picker on a series page navigates client-side to the season page', D, async (page) => {
  await page.goto(base + '/series/51025', { waitUntil: 'networkidle' });
  const first = page.locator('a[href^="/series/51025/season/"]').first();
  const href = await first.getAttribute('href');
  await page.evaluate(() => { window.__marker = 'alive'; });
  await first.click();
  await page.waitForURL(`**${href}`);
  const marker = await page.evaluate(() => window.__marker);
  const h1 = await page.locator('h1').first().textContent();
  const episodes = await page.locator('a[href*="/episode/"]').count();
  if (marker !== 'alive') throw new Error(`full page load, marker=${marker}`);
  if (!h1?.trim()) throw new Error('season page has no h1');
  if (episodes < 1) throw new Error(`no episode links on ${href}`);
  return `-> ${href} h1="${h1.trim()}" episodes=${episodes} client-side`;
});

await test('12. episode page shows guest stars and walks next/previous', D, async (page) => {
  await page.goto(base + '/series/1399/season/1/episode/1', { waitUntil: 'networkidle' });
  const guests = await page.locator('a[href^="/people/"]').count();
  if (guests < 1) throw new Error('no guest star links on episode 1');
  if (await page.locator('a[href$="/episode/0"]').count() !== 0) {
    throw new Error('episode 1 must not link to a previous episode');
  }
  const episode1H1 = (await page.locator('h1').first().textContent())?.trim();
  await page.locator('a[href$="/season/1/episode/2"]').first().click();
  await page.waitForURL('**/season/1/episode/2');
  const h1 = (await page.locator('h1').first().textContent())?.trim();
  // Pin the route param actually driving the render: a page that ignored it and
  // always rendered episode 1 would otherwise pass this check silently.
  if (!h1) throw new Error('episode 2 page has no h1');
  if (h1 === episode1H1) throw new Error(`episode 2 page rendered episode 1's title: "${h1}"`);
  await page.locator('a[href$="/season/1/episode/1"]').first().click();
  await page.waitForURL('**/season/1/episode/1');
  return `guests=${guests}; next -> "${h1}"; previous -> back to episode 1`;
});

await test('13. genre chip on a movie page navigates client-side to its genre page', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const chip = page.locator('a[href^="/movies/genre/"]').first();
  const href = await chip.getAttribute('href');
  const label = (await chip.textContent())?.trim();
  await page.evaluate(() => { window.__marker = 'alive'; });
  await chip.click();
  await page.waitForURL(`**${href}`);
  const marker = await page.evaluate(() => window.__marker);
  const h1 = (await page.locator('h1').first().textContent())?.trim();
  if (marker !== 'alive' || !h1) throw new Error(`marker=${marker} h1=${h1}`);
  if (!label || !h1.includes(label)) throw new Error(`h1="${h1}" does not contain chip text "${label}"`);
  return `-> ${href} h1="${h1}" client-side`;
});

await test('14. genre page pagination advances to page=2 with a different first card', D, async (page) => {
  await page.goto(base + '/movies/genre/28', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const firstBefore = (await page.locator('h4.truncate').first().textContent())?.trim();
  const next = page.getByRole('button', { name: /next page button/i });
  if (!(await next.count())) throw new Error('no next control');
  await next.first().click();
  await page.waitForURL(/\/movies\/genre\/28.*[?&]page=2/, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const firstAfter = (await page.locator('h4.truncate').first().textContent())?.trim();
  if (!firstAfter || firstAfter === firstBefore) {
    throw new Error(`first card unchanged after paging: "${firstBefore}"`);
  }
  return `page=1 "${firstBefore}" -> page=2 "${firstAfter}" url=${new URL(page.url()).pathname}${new URL(page.url()).search}`;
});

await test('15. watch providers render when available, and a review can be expanded', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  const providersSection = page.locator('section').filter({ hasText: 'Where to watch' });
  const hasProviders = await providersSection.count();
  if (hasProviders > 0) {
    const logos = await providersSection.locator('img').count();
    if (logos < 1) throw new Error('Where to watch section has no provider logos');
  }
  const toggle = page.getByRole('button', { name: 'Read more' }).first();
  const hasReviews = await toggle.count();
  let reviewResult = 'no reviews to expand';
  if (hasReviews > 0) {
    await toggle.click();
    const collapsed = await page.getByRole('button', { name: 'Show less' }).count();
    if (collapsed < 1) throw new Error('Read more did not turn into Show less');
    reviewResult = 'expanded a review';
  }
  return `providers section present=${hasProviders > 0}; ${reviewResult}`;
});

await test('16. Part of collection link scrolls to a collection grid with at least 2 cards', D, async (page) => {
  await page.goto(base + '/movies/634649', { waitUntil: 'networkidle' });
  const link = page.getByRole('link', { name: /^Part of / });
  if (!(await link.count())) throw new Error('no "Part of" collection link on /movies/634649');
  await link.first().click();
  await page.waitForTimeout(600);
  const target = page.locator('#collection');
  if (!(await target.count())) throw new Error('no #collection section on the page');
  const cards = await target.locator('h4.truncate').count();
  if (cards < 2) throw new Error(`collection grid has fewer than 2 cards (${cards})`);
  const inView = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top >= -10 && r.top <= window.innerHeight;
  });
  if (!inView) throw new Error('#collection was not scrolled into view after clicking the link');
  return `scrolled to #collection with ${cards} cards`;
});

await test('17. navbar search field opens the overlay, which reaches /search client-side', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { window.__marker = 'alive'; });

  // The desktop field is a trigger now: clicking it opens the palette instead
  // of taking inline input, and the palette's own input carries the typing.
  if (await page.locator('#search-desktop').count()) {
    throw new Error('the desktop navbar still renders an inline search input');
  }
  await page.getByRole('button', { name: 'Open search palette' }).click();
  const input = page.locator('#command-palette-input');
  await input.waitFor({ state: 'visible', timeout: 10000 });
  await input.fill('matrix');
  await page.waitForTimeout(800);

  // The last row always goes to the full results page.
  await page.getByText('Search all results for', { exact: false }).click();
  await page.waitForURL('**/search?q=matrix');
  await page.waitForTimeout(800);
  const marker = await page.evaluate(() => window.__marker);
  if (marker !== 'alive') throw new Error('full page load, marker=' + marker);
  const tabCount = await page.getByRole('tab').count();
  const cardCount = await page.locator('h4.truncate, a[href^="/people/"]').count();
  if (tabCount < 1) throw new Error('no tabs on /search');
  if (cardCount < 1) throw new Error('no result cards on /search');
  return `overlay -> /search?q=matrix client-side, tabs=${tabCount} cards=${cardCount}`;
});

await test('18. People tab filters to PersonCards; pagination keeps q and tab', D, async (page) => {
  await page.goto(base + '/search?q=matrix', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.getByRole('tab', { name: /^People/ }).click();
  await page.waitForURL((u) => u.search.includes('tab=person'));
  const personLinks = await page.locator('a[href^="/people/"]').count();
  if (personLinks < 1) throw new Error('no PersonCards after selecting the People tab');
  const next = page.getByRole('button', { name: /next page button/i });
  await next.click();
  await page.waitForTimeout(500);
  const url = new URL(page.url());
  if (!url.search.includes('q=matrix') || !url.search.includes('tab=person')) {
    throw new Error('pagination dropped q or tab: ' + url.search);
  }
  return `People tab -> ${personLinks} PersonCards; pagination kept "${url.search}"`;
});

await test('19. favorite heart while signed out opens the auth modal without navigating', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const heart = page.getByRole('button', { name: 'Add to favorites' }).first();
  const urlBefore = page.url();
  await heart.click();
  await page.waitForTimeout(600);
  const dialogCount = await page.locator('[role="dialog"]').count();
  if (!dialogCount) throw new Error('auth modal did not open');
  if (page.url() !== urlBefore) throw new Error(`navigated away to ${page.url()}`);
  return `modal opened (role=dialog x${dialogCount}), stayed on ${page.url()}`;
});

await test('20. favorite heart starts as "Add to favorites" without aria-pressed', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const hearts = page.locator('button[aria-label="Add to favorites"]');
  const count = await hearts.count();
  if (count < 1) throw new Error('no favorite button found');
  const pressed = await hearts.first().getAttribute('aria-pressed');
  if (pressed !== null) throw new Error(`aria-pressed was "${pressed}", expected none`);
  return `${count} favorite button(s), no aria-pressed, aria-label="Add to favorites"`;
});

await test('21. /trending type and window tabs drive the URL and swap the grid', D, async (page) => {
  await page.goto(base + '/trending', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const cardsBefore = await page.locator('h4.truncate').count();
  if (cardsBefore < 1) throw new Error('no cards on the default /trending view');
  await page.getByRole('tab', { name: 'This week' }).click();
  await page.waitForURL((u) => u.searchParams.get('window') === 'week', { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.getByRole('tab', { name: 'People' }).click();
  await page.waitForURL((u) => u.searchParams.get('type') === 'person', { timeout: 15000 });
  await page.waitForTimeout(1500);
  const personLinks = await page.locator('a[href^="/people/"]').count();
  if (personLinks < 1) throw new Error('no PersonCards after selecting the People tab');
  return `movies=${cardsBefore} cards -> people=${personLinks} cards, url=${new URL(page.url()).search}`;
});

await test('22. genre page sort filter pushes sort= , resets page and changes the grid', D, async (page) => {
  await page.goto(base + '/movies/genre/28?page=3', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const firstBefore = await page.locator('h4.truncate').first().textContent();
  await page.locator('[data-filter="sort"] button').first().click();
  await page.waitForTimeout(500);
  await page.getByRole('option', { name: 'Newest first' }).click();
  await page.waitForURL((u) => u.searchParams.get('sort') === 'newest', { timeout: 15000 });
  await page.waitForTimeout(2000);
  const url = new URL(page.url());
  if (url.searchParams.get('page')) throw new Error('page was not reset: ' + url.search);
  const firstAfter = await page.locator('h4.truncate').first().textContent();
  if (firstAfter === firstBefore) throw new Error('grid did not change after sorting by newest');
  const reset = page.getByRole('link', { name: 'Reset filters' });
  if (!(await reset.count())) throw new Error('Reset filters link did not appear');
  return `sort=newest, page reset, first card "${firstBefore}" -> "${firstAfter}"`;
});

await test('23. RelatedTabs on a movie page switch Similar -> Recommended', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const similar = page.getByRole('tab', { name: 'Similar' });
  if (!(await similar.count())) throw new Error('no Similar tab on the movie page');
  const before = await page.getByRole('tabpanel').first().textContent();
  await page.getByRole('tab', { name: 'Recommended' }).click();
  await page.waitForTimeout(1000);
  const selected = await page.getByRole('tab', { name: 'Recommended' }).getAttribute('aria-selected');
  if (selected !== 'true') throw new Error('Recommended tab did not become selected');
  const after = await page.getByRole('tabpanel').first().textContent();
  if (after === before) throw new Error('tab panel content did not change');
  return 'Similar -> Recommended swapped the grid';
});

await test('24. pagination preserves other query params and never duplicates page', D, async (page) => {
  await page.goto(base + '/movies/genre/28?sort=newest', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const next = page.getByRole('button', { name: /next page button/i }).first();
  await next.click();
  await page.waitForURL((u) => u.searchParams.get('page') === '2', { timeout: 15000 });
  const first = new URL(page.url());
  if (first.searchParams.get('sort') !== 'newest') throw new Error('lost sort: ' + first.search);
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /next page button/i }).first().click();
  await page.waitForURL((u) => u.searchParams.get('page') === '3', { timeout: 15000 });
  const second = new URL(page.url());
  if (second.searchParams.getAll('page').length !== 1)
    throw new Error('duplicate page param: ' + second.search);
  if (second.searchParams.get('sort') !== 'newest') throw new Error('lost sort: ' + second.search);
  return `page 1 -> 2 -> 3 keeping "${second.search}"`;
});

await test('33. notFound() returns a real HTTP 404 on every required-data route', D, async (page) => {
  // Regression guard for the streamed-200 bug: a loading.tsx at any segment
  // wraps it in a Suspense boundary, and Next flushes the status as soon as
  // the fallback is emitted — before the page body can throw. Any future
  // loading.tsx added above a notFound() re-breaks this check.
  const cases = [
    '/movies/0',
    '/series/0',
    '/people/0',
    '/movies?list=bogus',
    '/movies/genre/999999',
    '/series/genre/999999',
    '/series/1399/season/99',
    '/series/1399/season/1/episode/999',
  ];
  const bad = [];
  for (const path of cases) {
    const response = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    const status = response ? response.status() : 0;
    if (status !== 404) bad.push(`${path} -> ${status}`);
  }
  if (bad.length) throw new Error('expected 404, got: ' + bad.join(', '));
  return `404 on all ${cases.length}: ${cases.join(', ')}`;
});

await test('34. valid pages still return 200 after the 404 fix', D, async (page) => {
  const cases = ['/', '/movies/969681', '/series/51025', '/people/287', '/movies/genre/28'];
  const bad = [];
  for (const path of cases) {
    const response = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    const status = response ? response.status() : 0;
    if (status !== 200) bad.push(`${path} -> ${status}`);
  }
  if (bad.length) throw new Error('expected 200, got: ' + bad.join(', '));
  return `200 on all ${cases.length}`;
});

await test('35. MediaCard is a real anchor whose href matches the page it opens', D, async (page) => {
  await page.goto(base + '/movies?list=popular', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  // The card's <a> is a sibling overlay covering the Card, not a wrapper
  // around the <h4> title — nesting FavoriteButton's <button> inside the
  // <a> would be invalid HTML, so the anchor carries its accessible name via
  // aria-label instead of containing the visible title text. Before this
  // change the card was a <div onClick={router.push}> with no href at all.
  const anchor = page.locator('a[href^="/movies/"]').first();
  if (!(await anchor.count())) throw new Error('no MediaCard anchor found on /movies?list=popular');
  const href = await anchor.getAttribute('href');
  const label = await anchor.getAttribute('aria-label');
  if (!/^\/movies\/\d+$/.test(href || '')) throw new Error(`unexpected card href: ${href}`);
  if (!label) throw new Error('MediaCard overlay anchor is missing its aria-label');
  const titleMatch = await page.locator('h4.truncate', { hasText: label }).count();
  if (!titleMatch) throw new Error(`no h4.truncate matches overlay aria-label "${label}"`);
  await anchor.click();
  await page.waitForURL((u) => u.pathname === href, { timeout: 15000 });
  const heading = await page.locator('h1, p.font-bold').first().count();
  if (!heading) throw new Error(`card href ${href} did not open a detail page`);
  // Middle-click, Cmd/Ctrl-click and Enter-to-activate are native <a>
  // browser behavior, not app code — asserting the element really is an
  // <a> with an href (above) is what guarantees they work; this check does
  // not simulate them directly.
  return `card anchor ${href} navigates to its own href, aria-label="${label}"`;
});

await test('36. share button copies the page URL to the clipboard', D, async () => {
  // Needs its own context: clipboard-write is a per-context permission and
  // the shared `test` helper does not grant it.
  const context = await browser.newContext({
    viewport: D,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  try {
    await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const share = page.getByRole('button', { name: 'Share' });
    if (!(await share.count())) throw new Error('no Share button on the movie detail page');
    await share.first().click();
    await page.waitForTimeout(800);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    if (!copied.endsWith('/movies/969681')) {
      throw new Error(`clipboard held "${copied}", expected it to end with /movies/969681`);
    }
    const toast = await page.getByText('Link copied').count();
    return `clipboard="${copied}" toast=${toast}`;
  } finally {
    await context.close();
  }
});

await test('37. Recently Viewed appears on home only after visiting a detail page', D, async (page) => {
  const row = () => page.getByRole('heading', { name: 'Recently Viewed' });

  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  // A fresh context has an empty localStorage, so the row must be absent —
  // this is what keeps the pixel baseline for `home` unchanged.
  if (await row().count()) throw new Error('Recently Viewed rendered in a fresh context');

  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const stored = await page.evaluate(() => localStorage.getItem('ww:recent:v1'));
  if (!stored || !stored.includes('969681')) {
    throw new Error(`ww:recent:v1 did not record the visit: ${stored}`);
  }

  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  if (!(await row().count())) throw new Error('Recently Viewed missing after visiting a movie');
  const cards = await page.locator('a[href="/movies/969681"]').count();
  if (!cards) throw new Error('Recently Viewed row does not link back to the visited movie');
  return `absent when empty, present with ${cards} card(s) after one visit`;
});

await test('25. Cmd/Ctrl+K opens the palette and Enter navigates client-side to a result', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__marker = 'alive'; });
  await page.keyboard.press('ControlOrMeta+KeyK');
  const input = page.locator('#command-palette-input');
  await input.waitFor({ state: 'visible', timeout: 5000 });
  await input.fill('matrix');
  await page.waitForSelector('[role="option"]', { timeout: 10000 });
  const optionCount = await page.locator('[role="option"]').count();
  if (optionCount < 2) throw new Error('palette showed ' + optionCount + ' rows, expected hits + the search-all row');
  const lastRow = await page.locator('[role="option"]').last().innerText();
  if (!/Search all results for/.test(lastRow)) throw new Error('last row was not the search-all row: ' + lastRow);
  await input.press('Enter');
  await page.waitForURL((u) => /^\/(movies|series|people)\/\d+$/.test(u.pathname), { timeout: 10000 });
  const marker = await page.evaluate(() => window.__marker);
  if (marker !== 'alive') throw new Error('full page load, marker=' + marker);
  return `palette rows=${optionCount} -> ${new URL(page.url()).pathname} client-side`;
});

await test('26. palette arrow keys move the highlighted row and Escape closes it', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.keyboard.press('ControlOrMeta+KeyK');
  const input = page.locator('#command-palette-input');
  await input.waitFor({ state: 'visible', timeout: 5000 });
  await input.fill('matrix');
  await page.waitForSelector('[role="option"]', { timeout: 10000 });
  const options = page.locator('[role="option"]');
  if (await options.nth(0).getAttribute('aria-selected') !== 'true')
    throw new Error('first row was not selected by default');
  await input.press('ArrowDown');
  await page.waitForTimeout(200);
  if (await options.nth(1).getAttribute('aria-selected') !== 'true')
    throw new Error('ArrowDown did not move the highlight to the second row');
  if (await options.nth(0).getAttribute('aria-selected') !== 'false')
    throw new Error('the first row stayed selected after ArrowDown');
  const urlBefore = page.url();
  await input.press('Escape');
  await page.waitForTimeout(500);
  if (await page.locator('#command-palette-input').count())
    throw new Error('palette still mounted after Escape');
  if (page.url() !== urlBefore) throw new Error('Escape navigated away to ' + page.url());
  return `ArrowDown moved the highlight; Escape closed and stayed on ${page.url()}`;
});

await test('27. navbar People link opens /people and its pagination advances to page=2', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__marker = 'alive'; });
  await page.getByRole('link', { name: /^People$/ }).first().click();
  await page.waitForURL('**/people');
  if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('People link did a full page load');
  await page.waitForTimeout(1000);
  const firstBefore = await page.locator('a[href^="/people/"]').first().getAttribute('href');
  const cardCount = await page.locator('a[href^="/people/"]').count();
  if (cardCount < 2) throw new Error('only ' + cardCount + ' person cards on /people');
  await page.getByRole('button', { name: /next page button/i }).click();
  await page.waitForURL((u) => u.search.includes('page=2'), { timeout: 10000 });
  await page.waitForTimeout(1200);
  const firstAfter = await page.locator('a[href^="/people/"]').first().getAttribute('href');
  if (firstBefore === firstAfter) throw new Error('page=2 shows the same first person: ' + firstAfter);
  return `/people cards=${cardCount}, page 1 first=${firstBefore} -> page 2 first=${firstAfter}`;
});

await test('28. KeyCrew "Directed by" on a movie page navigates client-side to the person page', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const label = page.getByText('Directed by', { exact: true });
  if (!(await label.count())) throw new Error('no "Directed by" label on the movie page');
  const director = label.locator('xpath=following-sibling::span[1]').getByRole('link').first();
  const href = await director.getAttribute('href');
  if (!/^\/people\/\d+$/.test(String(href))) throw new Error('director link href was ' + href);
  await page.evaluate(() => { window.__marker = 'alive'; });
  await director.click();
  await page.waitForURL('**' + href, { timeout: 10000 });
  if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('full page load');
  return `Directed by -> ${href} client-side`;
});

await test('29. keyword chip on a movie page navigates client-side to its keyword page', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const chip = page.locator('a[href^="/keywords/"]').first();
  if (!(await chip.count())) throw new Error('no keyword chips rendered on /movies/969681');
  const href = await chip.getAttribute('href');
  const label = (await chip.textContent())?.trim();
  await page.evaluate(() => { window.__marker = 'alive'; });
  await chip.click();
  await page.waitForURL(`**${href}`);
  const marker = await page.evaluate(() => window.__marker);
  const h1 = (await page.locator('h1').first().textContent())?.trim();
  if (marker !== 'alive') throw new Error('full document reload, not client-side navigation');
  if (!label || !h1 || !h1.toLowerCase().includes(label.toLowerCase())) {
    throw new Error(`h1="${h1}" does not contain chip text "${label}"`);
  }
  return `-> ${href} h1="${h1}" client-side`;
});

await test('30. keyword page pagination advances to page=2 with a different first card', D, async (page) => {
  await page.goto(base + '/keywords/9715', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const firstBefore = (await page.locator('h4.truncate').first().textContent())?.trim();
  if (!firstBefore) throw new Error('no cards rendered on /keywords/9715');
  const next = page.getByRole('button', { name: /next page button/i });
  if (!(await next.count())) throw new Error('no next control');
  await next.first().click();
  await page.waitForURL(/\/keywords\/9715.*[?&]page=2/, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const firstAfter = (await page.locator('h4.truncate').first().textContent())?.trim();
  if (!firstAfter || firstAfter === firstBefore) {
    throw new Error(`first card unchanged after paging: "${firstBefore}"`);
  }
  return `page=1 "${firstBefore}" -> page=2 "${firstAfter}"`;
});

await test('31. gallery thumbnail opens the lightbox; ArrowRight steps; Escape closes', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const thumb = page.getByRole('button', { name: /^Open image 1 of \d+$/ });
  if (!(await thumb.count())) throw new Error('no gallery thumbnails rendered on /movies/969681');
  await thumb.first().click();
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  const counter = page.locator('[role="dialog"] span').filter({ hasText: /^\d+ \/ \d+$/ }).first();
  const before = (await counter.textContent())?.trim();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  const after = (await counter.textContent())?.trim();
  if (!before || !after || before === after) {
    throw new Error(`ArrowRight did not advance the counter: "${before}" -> "${after}"`);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  if ((await page.locator('[role="dialog"]').count()) && (await dialog.isVisible())) {
    throw new Error('lightbox did not close on Escape');
  }
  return `lightbox ${before} -> ${after}, closed on Escape`;
});

await test('32. network page renders its header and a populated series grid', D, async (page) => {
  await page.goto(base + '/networks/213', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const h1 = (await page.locator('h1').first().textContent())?.trim();
  if (!h1 || !/netflix/i.test(h1)) throw new Error(`unexpected h1: "${h1}"`);
  const cards = await page.locator('h4.truncate').count();
  if (cards < 1) throw new Error('no series cards rendered on /networks/213');
  const logo = await page.locator('h1').first().locator('xpath=preceding-sibling::img').count();
  return `h1="${h1}" cards=${cards} logo=${logo}`;
});

await test('38. /profiles signed out redirects to /auth', D, async (page) => {
  const res = await page.request.get(base + '/profiles', { maxRedirects: 0 });
  if (res.status() !== 307) throw new Error(`expected 307, got ${res.status()}`);
  const location = res.headers()['location'] || '';
  if (!location.endsWith('/auth')) throw new Error(`redirected to ${location}`);
  return `307 -> ${location}`;
});

await test('43. /upcoming signed out ends at /auth; the series hero is unchanged signed out', D, async (page) => {
  // /upcoming has a loading.tsx (it cannot 404), so, like /watchlist, its signed-out redirect can arrive
  // after a streamed 200 (meta refresh / client redirect) instead of as a 307: assert where it ends.
  await page.goto(base + '/upcoming', { waitUntil: 'load' });
  await page.waitForURL((u) => u.pathname === '/auth', { timeout: 15000 });
  await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor({ timeout: 10000 });
  // The series mapper gained status/last/next airings; the signed-out hero must still be Share + heart only.
  const res = await page.goto(base + '/series/1399', { waitUntil: 'load' });
  if (!res || res.status() !== 200) throw new Error(`/series/1399 returned ${res ? res.status() : 'nothing'}`);
  await page.getByRole('button', { name: 'Share', exact: true }).waitFor({ timeout: 15000 });
  await page.locator('button[aria-label="Add to favorites"]').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const controls = await page
    .getByRole('button', { name: /^(Add to watchlist|Mark as watched|Rate this title|Add to list)$/ })
    .count();
  if (controls) throw new Error(`${controls} library control(s) on the signed-out series hero`);
  return '/upcoming -> /auth; /series/1399 hero: Share + heart, no library controls';
});

await test('39. signed-out home has no personalised rows', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'load' });
  await page.getByRole('heading', { level: 2, name: 'Trending This Week', exact: true }).waitFor({ timeout: 20000 });
  const bad = (await page.locator('h2').allTextContents()).filter((t) => /Because you liked|Continue watching/i.test(t));
  if (bad.length) throw new Error(`personalised headings signed out: ${bad.join(' | ')}`);
  return 'no Because-you-liked or Continue-watching headings';
});

await test('40. custom lists: /lists and /lists/<id> redirect to /auth signed out; no list control on a detail hero', D, async (page) => {
  const out = [];
  for (const path of ['/lists', '/lists/cjld2cjxh0000qzrmn831i7rn', '/lists/not-a-cuid?page=2']) {
    const res = await page.request.get(base + path, { maxRedirects: 0 });
    const location = res.headers()['location'] || '';
    if (res.status() !== 307 || !location.endsWith('/auth')) throw new Error(`${path}: ${res.status()} -> ${location}`);
    out.push(`${path} 307`);
  }
  await page.goto(base + '/movies/969681', { waitUntil: 'load' });
  await page.getByRole('button', { name: 'Share', exact: true }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const n = await page.getByRole('button', { name: /^(Add to list|In \d+ lists?\. Change lists)$/ }).count();
  if (n !== 0) throw new Error(`${n} list triggers visible signed out`);
  return `${out.join(', ')}; movie hero has 0 list triggers`;
});

// Shared lists (/l/<token>). A positive check needs a shared list, i.e. database rows, so it lives in
// signed-in/lists.mjs; these need none. 41 runs no query at all (the token fails the format check first).
await test('41. shared list links: malformed tokens are a real 404 sent noindex and no-referrer; /lists still 307 signed out', D, async (page) => {
  const out = [];
  // Too short, too long, and the right length with a character base64url never uses.
  for (const path of ['/l/x', `/l/${'a'.repeat(44)}`, `/l/${'a'.repeat(42)}!?page=2`]) {
    const res = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    const h = res.headers();
    if (res.status() !== 404) throw new Error(`${path} returned ${res.status()}`);
    if (!/noindex/.test(h['x-robots-tag'] || '')) throw new Error(`${path} X-Robots-Tag: ${h['x-robots-tag']}`);
    if (h['referrer-policy'] !== 'no-referrer') throw new Error(`${path} Referrer-Policy: ${h['referrer-policy']}`);
    out.push(`${path} 404`);
  }
  const res = await page.request.get(base + '/lists', { maxRedirects: 0 });
  const location = res.headers()['location'] || '';
  if (res.status() !== 307 || !location.endsWith('/auth')) throw new Error(`/lists: ${res.status()} -> ${location}`);
  return `${out.join(', ')} (noindex, no-referrer); /lists 307 -> /auth`;
});

// Looks the token up, so the server's database must have the 20261204120000_list_share_token migration:
// without the column the lookup throws and the page answers 500 (app/l/error.tsx), not 404.
await test('42. shared list links: an unknown well-formed token is a real 404', D, async (page) => {
  const path = `/l/${randomBytes(32).toString('base64url')}`;
  const res = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
  if (res.status() !== 404) throw new Error(`${path} returned ${res.status()}`);
  return `${path} 404`;
});

await test('44. /stats redirects to /auth signed out, for any ?year=', D, async (page) => {
  const out = [];
  for (const path of ['/stats', '/stats?year=2025', '/stats?year=all']) {
    const res = await page.request.get(base + path, { maxRedirects: 0 });
    const location = res.headers()['location'] || '';
    if (res.status() !== 307 || !location.endsWith('/auth')) throw new Error(`${path}: ${res.status()} -> ${location}`);
    out.push(`${path} 307`);
  }
  return out.join(', ');
});

// Follow people. Signed out, neither half may touch the PersonFollow table: /following redirects before
// any read, and the hero's FollowButton never queries without a user.
await test('45. /following redirects to /auth signed out; a person hero has no Follow control signed out', D, async (page) => {
  const res = await page.request.get(base + '/following', { maxRedirects: 0 });
  const location = res.headers()['location'] || '';
  if (res.status() !== 307 || !location.endsWith('/auth')) throw new Error(`/following: ${res.status()} -> ${location}`);
  const person = await page.goto(base + '/people/287', { waitUntil: 'load' });
  if (!person || person.status() !== 200) throw new Error(`/people/287 returned ${person ? person.status() : 'nothing'}`);
  // "Sign In" renders once the session lookup has answered "signed out" after hydration.
  await page.locator('nav a[href="/auth"]', { hasText: 'Sign In' }).first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const controls = await page.getByRole('button', { name: /^Follow/ }).count();
  if (controls) throw new Error(`${controls} Follow control(s) on the signed-out person hero`);
  // The <h1> sits alone in its row, so the signed-out layout is the pre-feature one.
  const row = await page.locator('h1').first().evaluate((h) => ({ name: h.textContent, siblings: h.parentElement.children.length }));
  if (row.name !== 'Brad Pitt' || row.siblings !== 1) throw new Error(`h1 row: ${JSON.stringify(row)}`);
  return `/following 307 -> ${location}; /people/287: no Follow control, h1 alone in its row`;
});

// Where to watch, signed out (no writes). ?services=mine means the viewer's own services, and a signed-out
// visitor has none: the page must be the bare one, with no switch, settings link or Reset (isFiltered ignores
// services), and a detail page's public providers section must stay the US one with no personal line.
await test('46. where to watch signed out: ?services=mine is the plain genre page; detail providers stay US', D, async (page) => {
  const firstCard = async (path) => {
    const res = await page.goto(base + path, { waitUntil: 'networkidle' });
    if (!res || res.status() !== 200) throw new Error(`${path} returned ${res ? res.status() : 'nothing'}`);
    await page.locator('h4.truncate').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500);
    return page.locator('h4.truncate').first().textContent();
  };
  const bare = await firstCard('/movies/genre/28');
  const mine = await firstCard('/movies/genre/28?services=mine');
  if (mine !== bare) throw new Error(`first card differs: "${bare}" vs "${mine}"`);
  if (await page.locator('[data-filter="services"]').count()) throw new Error('services wrapper rendered signed out');
  if (await page.getByRole('switch', { name: 'On my services' }).count()) throw new Error('"On my services" switch signed out');
  if (await page.getByRole('link', { name: 'Choose your services' }).count()) throw new Error('"Choose your services" link signed out');
  if (await page.getByRole('link', { name: 'Reset filters' }).count()) throw new Error('Reset filters shown for services alone');

  const res = await page.goto(base + '/movies/634649', { waitUntil: 'networkidle' });
  if (!res || res.status() !== 200) throw new Error(`/movies/634649 returned ${res ? res.status() : 'nothing'}`);
  const section = page
    .getByRole('heading', { level: 2, name: 'Where to watch', exact: true })
    .locator('xpath=ancestor::section[1]');
  await section.waitFor({ timeout: 20000 });
  const logos = await section.locator('img').count();
  if (logos < 1) throw new Error('no provider logos in the US section');
  if (await section.getByText(/^Country:/).count()) throw new Error('personal "Country:" line signed out');
  return `first card "${bare}" with and without ?services=mine; /movies/634649: ${logos} US logos, no Country line`;
});

// Import and export refuse a signed-out visitor before any work; the signed-in side is signed-in/import-export.mjs.
await test('47. import and export signed out: /import is a 307 to /auth; GET /api/export is a 401 JSON, no-store, not a download', D, async (page) => {
  const res = await page.request.get(base + '/import', { maxRedirects: 0 });
  const location = res.headers()['location'] || '';
  if (res.status() !== 307 || !location.endsWith('/auth')) throw new Error(`/import: ${res.status()} -> ${location}`);
  const api = await page.request.get(base + '/api/export', { maxRedirects: 0 });
  const h = api.headers();
  if (api.status() !== 401) throw new Error(`/api/export returned ${api.status()}`);
  if (!/no-store/.test(h['cache-control'] || '')) throw new Error(`/api/export Cache-Control: ${h['cache-control']}`);
  if (h['content-disposition']) throw new Error(`/api/export Content-Disposition: ${h['content-disposition']}`);
  const body = await api.json();
  if (body.error !== 'unauthenticated') throw new Error(`/api/export body: ${JSON.stringify(body)}`);
  return `/import 307 -> /auth; /api/export 401 ${JSON.stringify(body)}, ${h['cache-control']}`;
});

await test('49. /pick redirects to /auth signed out, with or without filters', D, async (page) => {
  const out = [];
  for (const path of ['/pick', '/pick?type=movie&time=90&services=mine']) {
    const res = await page.request.get(base + path, { maxRedirects: 0 });
    const location = res.headers()['location'] || '';
    if (res.status() !== 307 || !location.endsWith('/auth')) throw new Error(`${path}: ${res.status()} -> ${location}`);
    out.push(`${path} 307`);
  }
  return out.join(', ');
});

// Private notes. Signed out, neither half may touch the TitleNote table.
await test('50. /notes redirects to /auth signed out; detail pages have no "Your note" signed out', D, async (page) => {
  for (const path of ['/notes', '/notes?q=x&page=2']) {
    const res = await page.request.get(base + path, { maxRedirects: 0 });
    const location = res.headers()['location'] || '';
    if (res.status() !== 307 || !location.endsWith('/auth')) throw new Error(`${path}: ${res.status()} -> ${location}`);
  }
  for (const path of ['/movies/634649', '/series/1399']) {
    const res = await page.goto(base + path, { waitUntil: 'load' });
    if (!res || res.status() !== 200) throw new Error(`${path} returned ${res ? res.status() : 'nothing'}`);
    // "Sign In" renders once the session lookup has answered "signed out" after hydration.
    await page.locator('nav a[href="/auth"]', { hasText: 'Sign In' }).first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(1500);
    if (await page.getByText('Your note').count()) throw new Error(`"Your note" on ${path} signed out`);
    if (await page.getByRole('button', { name: 'Add a note' }).count()) throw new Error(`"Add a note" on ${path} signed out`);
  }
  return '/notes 307 -> /auth; no note section on a movie or a series';
});

await test('51. /history redirects to /auth signed out', D, async (page) => {
  for (const path of ['/history', '/history?year=2025&page=2']) {
    const res = await page.request.get(base + path, { maxRedirects: 0 });
    const location = res.headers()['location'] || '';
    if (res.status() !== 307 || !location.endsWith('/auth')) throw new Error(`${path}: ${res.status()} -> ${location}`);
  }
  return '/history 307 -> /auth';
});

// The calendar feed (/cal/<token>, a route handler). Fetched without a session; a 404 must be the bare
// status with the capability-URL headers and no body, so nothing tells a malformed link from a dead one.
const feedIs404 = async (page, path) => {
  const res = await page.request.get(base + path, { maxRedirects: 0 });
  const h = res.headers();
  if (res.status() !== 404) throw new Error(`${path} returned ${res.status()}`);
  if ((await res.body()).length) throw new Error(`${path} 404 has a body`);
  if (!/noindex/.test(h['x-robots-tag'] || '')) throw new Error(`${path} X-Robots-Tag: ${h['x-robots-tag']}`);
  if (h['referrer-policy'] !== 'no-referrer') throw new Error(`${path} Referrer-Policy: ${h['referrer-policy']}`);
  if (!/no-store/.test(h['cache-control'] || '')) throw new Error(`${path} Cache-Control: ${h['cache-control']}`);
};

// Malformed tokens are refused before any query, so this passes with or without the CalendarFeed table.
await test('52. calendar feed: a malformed /cal/<token> is a real, empty 404', D, async (page) => {
  // Too short, too long, and the right length with a character base64url never uses.
  const paths = ['/cal/x', `/cal/${'a'.repeat(44)}`, `/cal/${'a'.repeat(42)}!`];
  for (const path of paths) await feedIs404(page, path);
  return `${paths.join(', ')}: 404, empty, noindex, no-referrer, no-store`;
});

// Looks the token up, so the server's database must have the 20261211120000_calendar_feed migration:
// without the table the lookup throws and the route answers 503 (as for any database failure), not 404.
await test('52b. calendar feed: an unknown well-formed /cal/<token> is the same real, empty 404', D, async (page) => {
  await feedIs404(page, `/cal/${randomBytes(32).toString('base64url')}`);
  return 'unknown token: 404, empty, noindex, no-referrer, no-store';
});

// Seen marks are signed-in only: signed out no card carries one and its link keeps the bare aria-label.
await test('53. signed-out genre page has no seen mark', D, async (page) => {
  const res = await page.goto(base + '/movies/genre/28', { waitUntil: 'load' });
  if (!res || res.status() !== 200) throw new Error(`returned ${res ? res.status() : 'nothing'}`);
  // "Sign In" renders once the session lookup has answered "signed out" after hydration.
  await page.locator('nav a[href="/auth"]', { hasText: 'Sign In' }).first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const cards = await page.locator('h4.truncate').count();
  if (cards < 1) throw new Error('no cards on the genre page');
  const marks = await page.locator('[data-seen-mark]').count();
  if (marks) throw new Error(`${marks} seen marks signed out`);
  const named = await page.locator('main a[aria-labelledby]').count();
  if (named) throw new Error(`${named} card links carry aria-labelledby signed out`);
  return `${cards} cards, 0 seen marks`;
});

// Arabic version (/ar, right-to-left). English must be untouched; Arabic must stay Arabic as you move around.
await test('54. /ar and /ar/movies/13 render lang="ar" dir="rtl" with an Arabic navbar', D, async (page) => {
  const out = [];
  for (const path of ['/ar', '/ar/movies/13']) {
    const res = await page.goto(base + path, { waitUntil: 'load' });
    if (!res || res.status() !== 200) throw new Error(`${path} returned ${res ? res.status() : 'nothing'}`);
    const html = await page.locator('html').evaluate((el) => ({ lang: el.lang, dir: el.dir, direction: getComputedStyle(el).direction }));
    if (html.lang !== 'ar' || html.dir !== 'rtl' || html.direction !== 'rtl') throw new Error(`${path}: ${JSON.stringify(html)}`);
    if (!(await page.locator('nav a[href="/ar/trending"]', { hasText: 'الرائج' }).count())) throw new Error(`${path}: no Arabic "Trending" link to /ar/trending`);
    out.push(`${path} ${html.lang}/${html.dir}`);
  }
  return out.join(', ');
});

await test('55. English pages keep lang="en", no dir, English navbar, unprefixed links', D, async (page) => {
  const out = [];
  for (const path of ['/', '/movies/13']) {
    const res = await page.goto(base + path, { waitUntil: 'load' });
    if (!res || res.status() !== 200) throw new Error(`${path} returned ${res ? res.status() : 'nothing'}`);
    const html = await page.locator('html').evaluate((el) => ({ lang: el.lang, dir: el.getAttribute('dir'), direction: getComputedStyle(el).direction }));
    if (html.lang !== 'en' || html.dir !== null || html.direction !== 'ltr') throw new Error(`${path}: ${JSON.stringify(html)}`);
    if (!(await page.locator('nav a[href="/trending"]', { hasText: 'Trending' }).count())) throw new Error(`${path}: no English "Trending" link`);
    const prefixed = await page.locator('a[href^="/ar/"]').count();
    // The language link is the one way into /ar from an English page.
    const switcher = await page.locator('a[data-language-switcher][href^="/ar"]').count();
    if (prefixed - switcher > 0) throw new Error(`${path}: ${prefixed - switcher} links under /ar on an English page`);
    out.push(`${path} ${html.lang}`);
  }
  return out.join(', ');
});

await test('56. links on an Arabic page stay under /ar, by href and by client-side navigation', D, async (page) => {
  await page.goto(base + '/ar', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const hrefs = await page.locator('main a[href^="/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  if (hrefs.length < 10) throw new Error(`only ${hrefs.length} internal links on /ar`);
  const escaped = hrefs.filter((h) => h !== '/ar' && !h.startsWith('/ar/') && !h.startsWith('/ar?'));
  if (escaped.length) throw new Error('links leaving /ar: ' + escaped.slice(0, 5).join(', '));
  // A HeroUI link (React Aria's router) and a card link (next-intl's Link).
  await page.locator('nav a[href="/ar/trending"]').first().click();
  await page.waitForURL(/\/ar\/trending$/, { timeout: 15000 });
  await page.locator('main a[href^="/ar/movies/"]').first().click();
  await page.waitForURL(/\/ar\/movies\/\d+$/, { timeout: 15000 });
  const lang = await page.locator('html').getAttribute('lang');
  if (lang !== 'ar') throw new Error(`after navigating, lang="${lang}"`);
  return `${hrefs.length} links, all under /ar; nav and card clicks ended at ${new URL(page.url()).pathname}`;
});

await test('57. Arabic status codes: /ar/movies/999999999 and /ar/nope are 404s; /en/... redirects to the unprefixed URL', D, async (page) => {
  const out = [];
  for (const path of ['/ar/movies/999999999', '/ar/series/999999999', '/ar/nope', '/ar/l/not-a-token']) {
    const res = await page.request.get(base + path, { maxRedirects: 0 });
    if (res.status() !== 404) throw new Error(`${path} returned ${res.status()}`);
    out.push(`${path} 404`);
  }
  const en = await page.request.get(base + '/en/movies/13', { maxRedirects: 0 });
  if (en.status() !== 308 || en.headers()['location'] !== '/movies/13') throw new Error(`/en/movies/13: ${en.status()} -> ${en.headers()['location']}`);
  const shared = await page.request.get(base + '/ar/l/not-a-token', { maxRedirects: 0 });
  if (shared.headers()['referrer-policy'] !== 'no-referrer') throw new Error('/ar/l/... has no Referrer-Policy: no-referrer');
  return out.join(', ') + ', /en/movies/13 308 -> /movies/13';
});

await test('58. /ar/watchlist signed out ends at /ar/auth; signed-in-only Arabic pages are a 307 to /ar/auth', D, async (page) => {
  for (const path of ['/ar/lists', '/ar/notes', '/ar/pick', '/ar/stats', '/ar/following', '/ar/import', '/ar/profiles', '/ar/history']) {
    const res = await page.request.get(base + path, { maxRedirects: 0 });
    const location = res.headers()['location'] || '';
    if (res.status() !== 307 || location !== '/ar/auth') throw new Error(`${path}: ${res.status()} -> ${location}`);
  }
  // /watchlist has a loading.tsx, so (as in English) the redirect arrives after a streamed 200.
  await page.goto(base + '/ar/watchlist', { waitUntil: 'load' });
  await page.waitForURL(/\/ar\/auth$/, { timeout: 15000 });
  const lang = await page.locator('html').getAttribute('lang');
  if (lang !== 'ar') throw new Error(`/ar/auth has lang="${lang}"`);
  return '8 pages 307 -> /ar/auth; /ar/watchlist ends at /ar/auth';
});

await test('60. /welcome redirects to /auth signed out, in both languages', D, async (page) => {
  for (const [path, to] of [['/welcome', '/auth'], ['/ar/welcome', '/ar/auth']]) {
    const res = await page.request.get(base + path, { maxRedirects: 0 });
    const location = res.headers()['location'] || '';
    if (res.status() !== 307 || !location.endsWith(to)) throw new Error(`${path}: ${res.status()} -> ${location}`);
  }
  return '/welcome 307 -> /auth; /ar/welcome 307 -> /ar/auth';
});

// Public profiles (/u/<token>, /ar/u/<token>). A positive check needs a profile that is on, i.e. database
// rows, so it lives in signed-in/public-profile.mjs. 61 runs no query (the token fails the format check first).
const profileIs404 = async (page, path) => {
  const res = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
  const h = res.headers();
  if (res.status() !== 404) throw new Error(`${path} returned ${res.status()}`);
  if (!/noindex/.test(h['x-robots-tag'] || '')) throw new Error(`${path} X-Robots-Tag: ${h['x-robots-tag']}`);
  if (h['referrer-policy'] !== 'no-referrer') throw new Error(`${path} Referrer-Policy: ${h['referrer-policy']}`);
};

await test('61. public profile links: malformed tokens are a real 404 sent noindex and no-referrer, in both languages', D, async (page) => {
  // Too short, too long, and the right length with a character base64url never uses.
  const paths = ['/u/x', `/u/${'a'.repeat(44)}`, `/u/${'a'.repeat(42)}!`, '/ar/u/x', `/ar/u/${'a'.repeat(44)}`];
  for (const path of paths) await profileIs404(page, path);
  return `${paths.join(', ')}: 404, noindex, no-referrer`;
});

// Looks the token up, so the server's database must have the 20261215120000_public_profile migration:
// without the table the lookup throws and the page answers 500 (app/[locale]/u/error.tsx), not 404.
await test('61b. public profile links: an unknown well-formed token is a real 404, in both languages', D, async (page) => {
  const token = randomBytes(32).toString('base64url');
  for (const path of [`/u/${token}`, `/ar/u/${token}`]) await profileIs404(page, path);
  return 'unknown token: 404 on /u and /ar/u, noindex, no-referrer';
});

// Cached detail pages (ISR). A session, cookie, header or searchParams read added to one of these pages makes
// Next render it per request again, silently; the header is the only sign. `next dev` never sends a cacheable
// Cache-Control, so the prerendered /auth is the control: without s-maxage there the server is not a
// production build and the check is skipped, never passed by a route that merely lost its header.
await test('62. the cached detail pages answer a cacheable Cache-Control (production build only)', D, async (page) => {
  const cacheControl = async (path) => (await page.request.get(base + path)).headers()['cache-control'] || '';
  const control = await cacheControl('/auth');
  if (!/s-maxage=\d+/.test(control)) return `SKIPPED: /auth answers "${control}", so this is not a production build (next dev)`;
  const paths = [
    '/movies/13', '/series/1399', '/series/1399/season/1', '/series/1399/season/1/episode/1', '/people/287',
    '/ar/movies/13',
  ];
  for (const path of paths) {
    // After a restart a cached page answers STALE with no Cache-Control until its regeneration finishes.
    let value = '';
    for (let tries = 0; tries < 10 && !value.includes('s-maxage=86400'); tries++) {
      if (tries) await page.waitForTimeout(1000);
      value = await cacheControl(path);
    }
    if (!value.includes('s-maxage=86400')) throw new Error(`${path} Cache-Control: ${value}`);
  }
  return `${paths.join(', ')}: s-maxage=86400`;
});

// Round 2. 63-65: the hero, the home carousel and the media viewers.
await test('63. home carousel: one h1, a pause control, one Tab stop, arrow keys, reduced motion and the Arabic direction', D, async (page) => {
  const real = () => page.evaluate(() => document.querySelector('.swiper').swiper.realIndex);
  const info = () => page.evaluate(() => {
    const el = document.activeElement;
    const sw = document.querySelector('.swiper');
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName, active: !!el.closest('.swiper-slide')?.classList.contains('swiper-slide-active'),
      inSwiper: !!el.closest('.swiper'), scrollLeft: sw.scrollLeft, x: Math.round(r.x), w: Math.round(r.width),
      href: el.getAttribute('href'), running: sw.swiper.autoplay.running,
    };
  });
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  const h1 = await page.locator('h1').count();
  if (h1 !== 1) throw new Error(`home has ${h1} h1 elements`);
  const links = await page.locator('.swiper-slide a[href]').count();
  if (links !== 20) throw new Error(`${links} slide links, expected 20`);
  const stops = await page.locator('.swiper-slide a[tabindex="0"]').count();
  if (stops !== 1) throw new Error(`${stops} tabbable slide links, expected 1`);

  // Pause and play. The mouse is moved off the carousel: hovering it also holds autoplay.
  const pause = page.getByRole('button', { name: 'Pause the slideshow' });
  await pause.click();
  await page.mouse.move(700, 880);
  const paused = await real();
  await page.waitForTimeout(3500);
  if ((await real()) !== paused) throw new Error('the carousel moved while paused');
  await page.getByRole('button', { name: 'Play the slideshow' }).click();
  await page.mouse.move(5, 895);
  await page.waitForTimeout(3500);
  if ((await real()) === paused) throw new Error('the carousel did not resume after Play');

  // Tab from the button lands on the slide on show.
  await pause.focus();
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const first = await info();
  if (first.tag !== 'A' || !first.active) throw new Error(`Tab from the pause button landed on ${JSON.stringify(first)}`);
  // Two quick arrow presses (Swiper refuses the second mid-transition), then Tab away: the carousel
  // must not pull the focus back when autoplay next advances.
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(60);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(600);
  await page.keyboard.press('Tab');
  await page.evaluate(() => { window.__away = document.activeElement; });
  const away = await info();
  if (away.inSwiper || away.tag === 'BODY') throw new Error(`Tab did not leave the carousel: ${JSON.stringify(away)}`);
  await page.waitForTimeout(3500);
  const kept = await page.evaluate(() => document.activeElement === window.__away);
  const later = await info();
  if (!kept) throw new Error(`the carousel took the focus back: ${JSON.stringify(later)}`);
  if (!later.running) throw new Error('autoplay did not resume after the focus left the carousel');

  // Back on the slide link: 20 ArrowRights visit 20 distinct titles and wrap, the focus always on the shown slide.
  await page.locator('.swiper-slide a[tabindex="0"]').focus();
  const seen = [];
  for (let i = 0; i < 21; i++) {
    const at = await info();
    if (at.tag !== 'A' || !at.active || at.scrollLeft !== 0 || at.x < 0 || at.x + at.w > 1440) throw new Error(`step ${i}: the focus is not on the shown slide: ${JSON.stringify(at)}`);
    if (at.running) throw new Error(`step ${i}: autoplay runs under keyboard focus`);
    seen.push(at.href);
    if (i < 20) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(500); }
  }
  if (new Set(seen).size !== 20 || seen[20] !== seen[0]) throw new Error(`visited ${new Set(seen).size} distinct slides, wrapped: ${seen[20] === seen[0]}`);
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => u.pathname === seen[0], { timeout: 15000 });

  // Reduced motion: stopped after hydration, the button offers Play.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Play the slideshow' }).waitFor({ timeout: 5000 });
  const still = await real();
  await page.waitForTimeout(4000);
  if ((await real()) !== still) throw new Error('the carousel moved under prefers-reduced-motion');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Arabic: slide links stay under /ar and ArrowLeft is next.
  await page.goto(base + '/ar', { waitUntil: 'networkidle' });
  const escaped = await page.locator('.swiper-slide a[href]').evaluateAll((els) => els.filter((e) => !e.getAttribute('href').startsWith('/ar/')).length);
  if (escaped) throw new Error(`${escaped} slide links leave /ar`);
  await page.locator('.swiper-slide a[tabindex="0"]').focus();
  const before = await real();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(500);
  const after = await real();
  const onShown = await page.evaluate(() => !!document.activeElement.closest('.swiper-slide-active'));
  if (after !== (before + 1) % 20 || !onShown) throw new Error(`/ar ArrowLeft: slide ${before} -> ${after}, focus on the shown slide: ${onShown}`);
  return `1 h1, 20 slide links, 1 Tab stop; pause and play; focus stayed away after a refused arrow; 20 distinct slides by ArrowRight; Enter opened ${seen[0]}; still under reduced motion; /ar ArrowLeft ${before} -> ${after}`;
});

await test('64. a trailer opens by keyboard with a titled frame and returns focus; the lightbox announces its position', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  const h1 = await page.locator('h1').allTextContents();
  if (h1.length !== 1 || !h1[0].trim()) throw new Error('h1s: ' + JSON.stringify(h1));
  const opener = page.locator('button[aria-label^="Play "]').first();
  const label = await opener.getAttribute('aria-label');
  const name = label.replace(/^Play /, '');
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.locator('[role="dialog"]');
  await dialog.waitFor({ timeout: 5000 });
  await page.waitForTimeout(1200); // as check 4: let the dialog take the focus before Escape
  const title = await dialog.locator('iframe').getAttribute('title');
  if (title !== name) throw new Error(`iframe title "${title}" is not "${name}"`);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached', timeout: 5000 });
  await page.waitForFunction((l) => document.activeElement?.getAttribute('aria-label') === l, label, { timeout: 5000 })
    .catch(() => { throw new Error('focus did not return to the trailer button'); });
  await page.getByRole('button', { name: /^Open image 1 of/ }).first().click();
  const live = page.locator('[role="dialog"] [aria-live="polite"]');
  await live.waitFor({ state: 'attached', timeout: 5000 });
  const before = await live.textContent();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const after = await live.textContent();
  if (before === after || !/^Image 2 of \d+$/.test(after)) throw new Error(`live region: "${before}" -> "${after}"`);
  return `h1 "${h1[0]}"; "${name}" opened by Enter, frame titled, focus back; lightbox "${before}" -> "${after}"`;
});

await test('65. list and detail pages have exactly one h1', D, async (page) => {
  const got = [];
  for (const path of ['/movies?list=popular', '/series?list=popular', '/series/51025', '/ar/movies?list=top_rated']) {
    await page.goto(base + path, { waitUntil: 'load' });
    // A ?list= page's title is inside the streamed grid, which can arrive after the load event.
    await page.locator('h1').first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
    const h1 = await page.locator('h1').allTextContents();
    if (h1.length !== 1 || !h1[0].trim()) throw new Error(`${path}: h1s ${JSON.stringify(h1)}`);
    got.push(`${path} "${h1[0]}"`);
  }
  return got.join('; ');
});

// 66-68: the site shell.
await test('66. security headers on a page, an API route, /tuner/ and the token URLs; handlers keep their own', D, async (page) => {
  const get = async (path) => (await page.request.get(base + path, { maxRedirects: 0 })).headers();
  for (const path of ['/', '/ar/people', '/api/health', '/tuner/', '/tuner/manifest.webmanifest']) {
    const h = await get(path);
    if (h['content-security-policy'] !== "frame-ancestors 'none'") throw new Error(`${path}: CSP is "${h['content-security-policy']}"`);
    if (h['x-frame-options'] !== 'DENY') throw new Error(`${path}: X-Frame-Options is "${h['x-frame-options']}"`);
    if (h['x-content-type-options'] !== 'nosniff') throw new Error(`${path}: X-Content-Type-Options is "${h['x-content-type-options']}"`);
    if (h['referrer-policy'] !== 'strict-origin-when-cross-origin') throw new Error(`${path}: Referrer-Policy is "${h['referrer-policy']}"`);
    if (!/^max-age=\d{8,}/.test(h['strict-transport-security'] || '')) throw new Error(`${path}: no Strict-Transport-Security`);
    if (!/camera=\(\)/.test(h['permissions-policy'] || '')) throw new Error(`${path}: no Permissions-Policy`);
  }
  // The token pages keep the stricter policy, exactly (the signed-in harness compares with ===); the reset
  // page is same-origin, because a no-referrer page's plain form post is refused (Origin: null).
  for (const [path, policy] of [['/l/not-a-token', 'no-referrer'], ['/ar/u/not-a-token', 'no-referrer'], ['/auth/reset', 'same-origin'], ['/ar/auth/reset', 'same-origin'], ['/cal/not-a-token', 'no-referrer']]) {
    const h = await get(path);
    if (h['referrer-policy'] !== policy) throw new Error(`${path}: Referrer-Policy is "${h['referrer-policy']}"`);
    if (h['x-frame-options'] !== 'DENY') throw new Error(`${path}: X-Frame-Options is "${h['x-frame-options']}"`);
    if (h['x-content-type-options'] !== 'nosniff') throw new Error(`${path}: X-Content-Type-Options is "${h['x-content-type-options']}"`);
  }
  // The relay answers with its own sandbox policy (or nothing while it is off), never the site-wide one.
  const relay = await get('/api/tuner/proxy');
  if (/frame-ancestors/.test(relay['content-security-policy'] || '')) throw new Error(`relay CSP is "${relay['content-security-policy']}"`);
  if (relay['x-frame-options'] !== 'DENY') throw new Error('relay has no X-Frame-Options');
  return '5 URLs carry all six headers; token URLs and the feed stay no-referrer, the reset page same-origin; the relay keeps its own CSP';
});

await test('67. the skip link is the first Tab stop, appears on focus and moves focus to <main>', D, async (page) => {
  const out = [];
  for (const [path, text] of [['/people', 'Skip to main content'], ['/ar/people', 'تخطَّ إلى المحتوى الرئيسي']]) {
    await page.goto(base + path, { waitUntil: 'load' });
    const link = page.locator('a[href="#main"]');
    const hidden = await link.boundingBox();
    if (hidden && hidden.width > 2) throw new Error(`${path}: the skip link is visible before focus (${hidden.width}px wide)`);
    await page.keyboard.press('Tab');
    const first = await page.evaluate(() => ({ href: document.activeElement?.getAttribute('href'), text: document.activeElement?.textContent }));
    if (first.href !== '#main' || first.text !== text) throw new Error(`${path}: first Tab stop is ${JSON.stringify(first)}`);
    const shown = await link.boundingBox();
    if (!shown || shown.width < 40 || shown.height < 20 || shown.y < 0 || shown.x < 0) throw new Error(`${path}: the focused skip link is not on screen: ${JSON.stringify(shown)}`);
    await page.keyboard.press('Enter');
    const target = await page.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id}`);
    if (target !== 'MAIN#main') throw new Error(`${path}: Enter moved focus to ${target}`);
    // The next Tab lands inside <main>, not back in the bar.
    await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => !!document.activeElement?.closest('main')))) throw new Error(`${path}: Tab after the skip link left <main>`);
    out.push(`${path} "${text}"`);
  }
  const landmarks = await page.evaluate(() => ({
    banner: document.querySelectorAll('body header').length,
    nav: document.querySelector('header > nav')?.getAttribute('aria-label'),
    footer: document.querySelector('main + footer')?.textContent || '',
  }));
  if (landmarks.banner !== 1 || !landmarks.nav) throw new Error(`landmarks: ${JSON.stringify(landmarks)}`);
  if (!/TMDB/.test(landmarks.footer) || !/JustWatch/.test(landmarks.footer)) throw new Error('the footer lacks the TMDB notice or the JustWatch credit');
  return out.join(', ') + `; one <header> with <nav aria-label="${landmarks.nav}">; footer credits TMDB and JustWatch`;
});

await test('68. mobile menu: the toggle shows a focus ring, Tab never reaches the page under the open menu, Escape returns focus', M, async (page) => {
  await page.goto(base + '/people', { waitUntil: 'networkidle' });
  const toggle = page.locator('nav button[aria-controls="navbar-mobile-menu"]');
  await page.keyboard.press('Tab'); // the skip link
  await page.keyboard.press('Tab');
  if (!(await toggle.evaluate((el) => el === document.activeElement))) throw new Error('the second Tab stop at 390px is not the menu toggle');
  const ring = await toggle.evaluate((el) => getComputedStyle(el).boxShadow);
  // --focus is #006fee in both themes.
  if (!/rgb\(0, 111, 238\) 0px 0px 0px 2px/.test(ring)) throw new Error('the focused toggle has no 2px focus ring: ' + ring);
  if ((await toggle.getAttribute('aria-pressed')) !== null) throw new Error('the toggle still sets aria-pressed');
  await page.keyboard.press('Enter');
  await page.locator('nav ul[data-open="true"]').waitFor({ timeout: 5000 });
  const inert = await page.evaluate(() => ['main', 'main + footer', 'a[href="#main"]'].map((s) => document.querySelector(s)?.hasAttribute('inert')));
  if (inert.some((v) => !v)) throw new Error(`not inert under the open menu (main, footer, skip link): ${inert}`);
  let stops = 0;
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const where = await page.evaluate(() => {
      const el = document.activeElement;
      return !el || el === document.body ? 'body' : el.closest('header') ? 'header' : el.closest('[data-rac], [role="dialog"], [role="menu"]') ? 'overlay' : `${el.tagName} outside the bar`;
    });
    if (where !== 'header' && where !== 'body') throw new Error(`Tab ${i + 1} reached ${where}`);
    if (where === 'header') stops++;
  }
  await page.locator('#search-mobile').focus().catch(() => {});
  await page.keyboard.press('Escape');
  await page.locator('nav ul[data-open="true"]').waitFor({ state: 'detached', timeout: 5000 });
  if (!(await toggle.evaluate((el) => el === document.activeElement))) throw new Error('Escape did not return focus to the toggle');
  if (await page.evaluate(() => document.querySelector('main').hasAttribute('inert'))) throw new Error('<main> is still inert after the menu closed');
  return `2px #006fee ring; 40 Tabs stayed in the bar and menu (${stops} stops); Escape refocused the toggle`;
});

// 69-71: the auth forms and the client bundle.
await test('69. auth fields name their purpose (autocomplete) on sign-in, sign-up and forgot', D, async (page) => {
  const token = async (label) => page.getByLabel(label, { exact: true }).getAttribute('autocomplete');
  await page.goto(base + '/auth', { waitUntil: 'networkidle' });
  const signIn = [await token('Email'), await token('Password')];
  if (signIn.join() !== 'email,current-password') throw new Error(`sign-in: ${signIn}`);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).waitFor({ timeout: 5000 });
  const signUp = [await token('Name'), await token('Email'), await token('Password')];
  if (signUp.join() !== 'name,email,new-password') throw new Error(`sign-up: ${signUp}`);
  await page.goto(base + '/auth/forgot', { waitUntil: 'networkidle' });
  const forgot = await token('Email');
  if (forgot !== 'email') throw new Error(`forgot: ${forgot}`);
  return 'email/current-password, name/email/new-password, email';
});

await test('70. no page script carries zod (its locale packs) on home, a detail page, /search or /auth', D, async (page) => {
  const scripts = new Map();
  page.on('response', (res) => {
    if (res.url().includes('/_next/static/') && res.url().split('?')[0].endsWith('.js')) scripts.set(res.url(), res);
  });
  for (const path of ['/', '/movies/13', '/search?q=alien', '/auth']) {
    await page.goto(base + path, { waitUntil: 'networkidle' });
  }
  if (scripts.size < 5) throw new Error(`only ${scripts.size} scripts seen`);
  const withZod = [];
  for (const [url, res] of scripts) {
    const body = await res.text().catch(() => '');
    // German and Japanese "invalid" from zod's locale packs: nothing else in the app says them.
    if (body.includes('Ungültige') || body.includes('無効')) withZod.push(url.split('/').pop());
  }
  if (withZod.length) throw new Error(`zod is in ${withZod.join(', ')}`);
  return `${scripts.size} scripts, none with zod`;
});

await test('71. sign-in checks the email and password length in the browser, with no request', D, async (page) => {
  let posted = false;
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/api/auth/callback/credentials')) posted = true;
  });
  await page.goto(base + '/auth', { waitUntil: 'networkidle' });
  // Passes the browser's own type="email" check, fails the form's.
  await page.getByLabel('Email', { exact: true }).fill('ada@example');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await page.getByText('Email must be a valid email address', { exact: true }).waitFor({ timeout: 5000 });
  await page.getByText('Password must be at least 8 characters long', { exact: true }).waitFor({ timeout: 5000 });
  await page.waitForTimeout(500);
  if (posted) throw new Error('a sign-in request was sent for an invalid form');
  return 'both messages, no request';
});

// 72-74: metadata, structured data and the root error boundary.
await test('72. detail, season, episode and person pages carry valid JSON-LD in both languages', D, async (page) => {
  const read = async (path) => {
    await page.goto(base + path, { waitUntil: 'load' });
    const raw = await page.locator('script[type="application/ld+json"]').allTextContents();
    return raw.map((text) => JSON.parse(text)); // a script that does not parse fails the check here
  };
  for (const [path, type, lang] of [['/movies/13', 'Movie', 'en'], ['/ar/movies/13', 'Movie', 'ar'], ['/series/1399', 'TVSeries', 'en']]) {
    const docs = await read(path);
    if (docs.length !== 1) throw new Error(`${path}: ${docs.length} JSON-LD scripts`);
    const [doc] = docs;
    if (doc['@type'] !== type || doc.inLanguage !== lang || !String(doc.url).endsWith(path) || !doc.name) throw new Error(`${path}: ${JSON.stringify({ type: doc['@type'], url: doc.url, inLanguage: doc.inLanguage })}`);
  }
  for (const path of ['/people/287', '/ar/people/287']) {
    const docs = await read(path);
    const person = docs.find((d) => d['@type'] === 'Person');
    const crumbs = docs.find((d) => d['@type'] === 'BreadcrumbList');
    if (!person || !String(person.url).endsWith(path)) throw new Error(`${path}: Person is ${JSON.stringify(person && person.url)}`);
    if (!crumbs || crumbs.itemListElement.length !== 3) throw new Error(`${path}: breadcrumb has ${crumbs && crumbs.itemListElement.length} items`);
  }
  // Season and episode pages: the thing itself and the trail its own breadcrumbs show (series > season
  // [> episode]). Every crumb must be a real page; its origin is siteUrl(), so the path is asked of this server.
  const crumbStatus = new Map();
  for (const [path, type, lang, length] of [
    ['/series/1399/season/1', 'TVSeason', 'en', 2], ['/ar/series/1399/season/1', 'TVSeason', 'ar', 2],
    ['/series/1399/season/1/episode/1', 'TVEpisode', 'en', 3], ['/ar/series/1399/season/1/episode/1', 'TVEpisode', 'ar', 3],
    ['/series/1399/season/0', 'TVSeason', 'en', 2], // Specials: described like any other season
  ]) {
    const docs = await read(path);
    if (docs.length !== 2) throw new Error(`${path}: ${docs.length} JSON-LD scripts`);
    const thing = docs.find((d) => d['@type'] === type);
    const trail = docs.find((d) => d['@type'] === 'BreadcrumbList');
    const seasonPath = path.replace(/\/episode\/\d+$/, '');
    const seriesPath = seasonPath.replace(/\/season\/\d+$/, '');
    const seasonNumber = Number(seasonPath.split('/').pop());
    if (!thing || thing.inLanguage !== lang || !String(thing.url).endsWith(path) || !thing.name) throw new Error(`${path}: ${JSON.stringify(thing && { url: thing.url, inLanguage: thing.inLanguage, name: thing.name })}`);
    if (thing.partOfSeries?.['@type'] !== 'TVSeries' || !String(thing.partOfSeries.url).endsWith(seriesPath)) throw new Error(`${path}: partOfSeries ${JSON.stringify(thing.partOfSeries)}`);
    if (type === 'TVSeason' && thing.seasonNumber !== seasonNumber) throw new Error(`${path}: seasonNumber ${thing.seasonNumber}`);
    if (type === 'TVEpisode' && (thing.episodeNumber !== 1 || thing.partOfSeason?.seasonNumber !== seasonNumber || !String(thing.partOfSeason.url).endsWith(seasonPath))) throw new Error(`${path}: episode ${thing.episodeNumber}, partOfSeason ${JSON.stringify(thing.partOfSeason)}`);
    const items = trail ? trail.itemListElement : [];
    if (items.length !== length || !String(items[length - 1].item).endsWith(path)) throw new Error(`${path}: breadcrumb ${JSON.stringify(items.map((i) => i.item))}`);
    for (const { name, item } of items) {
      const crumb = new URL(item).pathname;
      if (!crumbStatus.has(crumb)) crumbStatus.set(crumb, (await page.request.get(base + crumb)).status());
      if (!name || crumbStatus.get(crumb) !== 200) throw new Error(`${path}: crumb "${name}" ${crumb} answered ${crumbStatus.get(crumb)}`);
    }
  }
  return `Movie (en, ar), TVSeries, Person + 3-item BreadcrumbList (en, ar), TVSeason + 2 crumbs (en, ar, season 0), TVEpisode + 3 crumbs (en, ar); ${crumbStatus.size} crumb pages answer 200; every script parses`;
});

await test('73. home shares one 1200x630 image as a large card in both languages; a person page shares its portrait as a small one', D, async (page) => {
  const meta = (selector) => page.locator(selector).first().getAttribute('content', { timeout: 5000 });
  const out = [];
  const images = [];
  for (const path of ['/', '/ar']) {
    await page.goto(base + path, { waitUntil: 'load' });
    const title = await meta('meta[property="og:title"]');
    const description = await meta('meta[name="description"]');
    const ogDescription = await meta('meta[property="og:description"]');
    const image = await meta('meta[property="og:image"]');
    const size = `${await meta('meta[property="og:image:width"]')}x${await meta('meta[property="og:image:height"]')}`;
    const card = await meta('meta[name="twitter:card"]');
    const twitterImage = await meta('meta[name="twitter:image"]');
    if (title !== 'Watch Wave') throw new Error(`${path}: og:title "${title}"`);
    if (!description || description !== ogDescription) throw new Error(`${path}: description "${description}" vs og "${ogDescription}"`);
    // The image is a file in public/, never localized: the same URL on both pages, with no /ar in it.
    if (new URL(image).pathname !== '/share.png') throw new Error(`${path}: og:image "${image}"`);
    if (size !== '1200x630') throw new Error(`${path}: og:image size ${size}`);
    if (card !== 'summary_large_image' || twitterImage !== image) throw new Error(`${path}: twitter:card "${card}", twitter:image "${twitterImage}"`);
    images.push(image);
    out.push(`${path} ${description.length} chars`);
  }
  if (images[0] !== images[1]) throw new Error(`og:image differs by language: ${images.join(' vs ')}`);
  // Its origin is siteUrl(), so the path is asked of this server; the file must be what the tags say.
  const file = await page.request.get(base + new URL(images[0]).pathname);
  const type = file.headers()['content-type'];
  const body = file.status() === 200 ? await file.body() : null;
  if (!body || type !== 'image/png') throw new Error(`/share.png answered ${file.status()} ${type}`);
  if (body.readUInt32BE(16) !== 1200 || body.readUInt32BE(20) !== 630 || body.length >= 150 * 1024) throw new Error(`/share.png is ${body.readUInt32BE(16)}x${body.readUInt32BE(20)}, ${body.length} bytes`);
  // Link previews read the "*" group of robots.txt: none of its rules (a prefix, "*" any run) may match the file.
  const robots = await (await page.request.get(base + '/robots.txt')).text();
  const everyone = robots.split(/\n\s*\n/).find((group) => /^User-Agent: \*$/m.test(group)) || '';
  const rules = [...everyone.matchAll(/^Disallow: (.+)$/gm)].map((m) => m[1]);
  const matches = (rule) => new RegExp('^' + rule.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')).test('/share.png');
  const blocking = rules.filter(matches);
  if (!rules.length || blocking.length) throw new Error(`robots.txt: ${rules.length} rules for *, blocking /share.png: ${blocking.join(' ')}`);
  await page.goto(base + '/people/287', { waitUntil: 'load' });
  const portrait = await meta('meta[property="og:image"]');
  const personCard = await meta('meta[name="twitter:card"]');
  if (!String(portrait).includes('/h632/') || personCard !== 'summary') throw new Error(`/people/287 og:image "${portrait}", twitter:card "${personCard}"`);
  return out.join(', ') + `; /share.png 1200x630 image/png, ${(body.length / 1024).toFixed(1)} KB, same URL in both; /people/287 shares an h632 portrait as a summary card`;
});

await test('74. meta descriptions are at most 160 characters; an unknown movie is still a 404', D, async (page) => {
  const out = [];
  for (const path of ['/people/287', '/ar/people/287', '/movies/13', '/series/1399']) {
    await page.goto(base + path, { waitUntil: 'load' });
    const description = await page.locator('meta[name="description"]').first().getAttribute('content', { timeout: 5000 });
    if (!description || description.length > 160) throw new Error(`${path}: description is ${description ? description.length : 0} characters`);
    out.push(`${path} ${description.length}`);
  }
  // The root error boundary adds no Suspense, so notFound() keeps its status.
  const missing = await page.request.get(base + '/movies/999999999');
  if (missing.status() !== 404) throw new Error(`/movies/999999999 answered ${missing.status()}`);
  return out.join(', ') + '; /movies/999999999 404';
});

// The Arabic release switch (src/i18n/release.ts) decides which half of check 59 applies.
const arabicReleased = /ARABIC_RELEASED\s*=\s*true/.test(
  readFileSync(new URL('../../src/i18n/release.ts', import.meta.url), 'utf8'),
);

if (arabicReleased) {
await test('59. the language link goes to the same page in the other language, query string included', D, async (page) => {
  await page.goto(base + '/movies?list=popular&page=2', { waitUntil: 'load' });
  const toArabic = page.locator('nav a[data-language-switcher]:visible');
  const attrs = await toArabic.evaluate((el) => ({ lang: el.lang, hreflang: el.hreflang, text: el.textContent }));
  if (attrs.lang !== 'ar' || attrs.hreflang !== 'ar' || attrs.text !== 'العربية') throw new Error(`English page link: ${JSON.stringify(attrs)}`);
  await toArabic.click();
  await page.waitForURL((url) => url.pathname === '/ar/movies' && url.search === '?list=popular&page=2', { timeout: 15000 });
  if ((await page.locator('html').getAttribute('dir')) !== 'rtl') throw new Error('Arabic page is not rtl after switching');
  const toEnglish = page.locator('nav a[data-language-switcher]:visible');
  const back = await toEnglish.evaluate((el) => ({ lang: el.lang, text: el.textContent }));
  if (back.lang !== 'en' || back.text !== 'English') throw new Error(`Arabic page link: ${JSON.stringify(back)}`);
  await toEnglish.click();
  await page.waitForURL((url) => url.pathname === '/movies' && url.search === '?list=popular&page=2', { timeout: 15000 });
  if ((await page.locator('html').getAttribute('lang')) !== 'en') throw new Error('English page is not lang="en" after switching back');
  return '/movies?list=popular&page=2 -> /ar/movies?list=popular&page=2 -> back';
});
} else {
  await test('59. before Arabic is released nothing leads to /ar and /ar is noindex', D, async (page) => {
    await page.goto(base + '/movies?list=popular&page=2', { waitUntil: 'load' });
    const links = await page.locator('a[data-language-switcher]').count();
    if (links !== 0) throw new Error(`${links} language link(s) on an English page`);
    const hreflang = await page.locator('link[hreflang]').count();
    if (hreflang !== 0) throw new Error(`${hreflang} hreflang link(s) on an English page`);
    const englishRobots = await page.locator('meta[name="robots"]').count();
    if (englishRobots !== 0) throw new Error('an English page carries a robots meta tag');
    const sitemap = await (await page.request.get(base + '/sitemap.xml')).text();
    if (/\/ar(\/|<)/.test(sitemap) || sitemap.includes('hreflang')) throw new Error('the sitemap names Arabic pages');
    for (const path of ['/ar', '/ar/movies/13', '/ar/people']) {
      await page.goto(base + path, { waitUntil: 'load' });
      const robots = await page.locator('meta[name="robots"]').getAttribute('content');
      if (!robots || !robots.includes('noindex')) throw new Error(`${path} robots: ${robots}`);
      if ((await page.locator('a[data-language-switcher]').count()) !== 0) throw new Error(`${path} shows a language link`);
    }
    return 'no language link, no hreflang, English-only sitemap, /ar noindex';
  });
}

await browser.close();

let failed = 0;
for (const r of results) {
  const errs = r.consoleErrors.length ? ` | CONSOLE ERRORS(${r.consoleErrors.length}): ${r.consoleErrors.slice(0, 3).join(' ;; ')}` : '';
  if (r.status === 'FAIL' || r.consoleErrors.length) failed++;
  console.log(`${r.status === 'PASS' && !r.consoleErrors.length ? 'PASS' : 'FAIL'} ${r.name} -> ${r.detail}${errs}`);
}
console.log(`\n${results.length - failed}/${results.length} behaviour tests passed`);
