// Visual-regression screenshot harness for watch-wave.
// Usage: node shoot.mjs <outDir> [baseUrl=http://localhost:3100]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const outDir = process.argv[2];
const baseUrl = process.argv[3] || 'http://localhost:3100';

if (!outDir) {
  console.error('Usage: node shoot.mjs <outDir> [baseUrl]');
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

// Fixed TMDB ids for the two detail pages, so the baseline slugs
// (movies-969681-*, series-51025-*) stay stable across runs instead of
// depending on whatever a live "popular" list happens to rank first.
const MOVIE_DETAIL_ID = 969681;
const SERIES_DETAIL_ID = 51025;

const VIEWPORTS = [
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1440', width: 1440, height: 900 },
];

const DISABLE_ANIM_CSS = '*{animation:none!important;transition:none!important;}';

const STATIC_PAGES = [
  { slug: 'home', path: '/' },
  { slug: 'trending', path: '/trending' },
  { slug: 'movies-popular', path: '/movies?list=popular' },
  { slug: 'movies-top_rated', path: '/movies?list=top_rated' },
  { slug: 'series-popular', path: '/series?list=popular' },
  { slug: 'search-matrix', path: '/search?q=matrix' },
  { slug: 'people', path: '/people' },
  { slug: 'auth', path: '/auth' },
  { slug: 'profiles', path: '/profiles' },
  { slug: 'favorites-signed-out', path: '/favorites' },
];

function slugify(url) {
  return url.replace(/^https?:\/\/[^/]+/, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'root';
}

async function discoverDetailHref(browser, listPath, hrefPrefix) {
  // Preferred path: an <a href="..."> pointing at a detail page.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  let href = null;
  try {
    await page.goto(baseUrl + listPath, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1500);
    href = await page.locator(`a[href^="${hrefPrefix}"]`).first().getAttribute('href').catch(() => null);

    // Fallback: watch-wave's MediaCard navigates via onClick + router.push
    // rather than a real <a href>, so click the first card and read the
    // resulting URL instead.
    if (!href) {
      // MediaCard renders its title as <h4 class="... truncate ...">; clicking
      // it bubbles to the card's onClick(router.push) handler.
      const cardTitle = page.locator('h4.truncate').first();
      const cardCount = await cardTitle.count().catch(() => 0);
      if (cardCount > 0) {
        await Promise.all([
          page.waitForURL((url) => url.pathname.startsWith(hrefPrefix), { timeout: 10000 }).catch(() => null),
          cardTitle.click({ timeout: 5000 }).catch(() => null),
        ]);
        const current = new URL(page.url());
        if (current.pathname.startsWith(hrefPrefix)) {
          href = current.pathname;
        }
      }
    }
  } catch (e) {
    href = null;
  } finally {
    await context.close();
  }
  return href;
}

// Check whether a fixed detail path resolves (HTTP 200) so we can prefer it
// over click-through discovery.
async function checkFixedDetailPage(browser, detailPath) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  let ok = false;
  try {
    const resp = await page.goto(baseUrl + detailPath, { waitUntil: 'networkidle', timeout: 30000 });
    ok = !!resp && resp.status() === 200;
  } catch (e) {
    ok = false;
  } finally {
    await context.close();
  }
  return ok;
}

// Resolve one detail page to shoot: prefer the fixed id (stable slug, matches
// the committed baseline); fall back to click-through discovery from the
// list page only if the fixed page doesn't return 200.
async function resolveDetailPage(browser, { label, fixedPath, fixedSlug, listPath, hrefPrefix }) {
  const fixedOk = await checkFixedDetailPage(browser, fixedPath);
  if (fixedOk) {
    console.log(`${label} detail page: using fixed path ${fixedPath}`);
    return { slug: fixedSlug, path: fixedPath };
  }

  console.log(`${label} detail page: fixed path ${fixedPath} did not return 200, falling back to click-through discovery from ${listPath}`);
  const href = await discoverDetailHref(browser, listPath, hrefPrefix);
  if (!href) return null;
  console.log(`${label} detail page: using discovered path ${href}`);
  return { slug: slugify(href) || `${label}-detail`, path: href };
}

async function capturePage(browser, def, manifest) {
  const entry = {
    slug: def.slug,
    requestedPath: def.path,
    finalUrl: null,
    title: null,
    imgCount: null,
    linkCount: null,
    headings: [],
    consoleErrors: [],
    styles: {},
    error: null,
  };

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    try {
      const resp = await page.goto(baseUrl + def.path, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(1500);
      await page.addStyleTag({ content: DISABLE_ANIM_CSS });
      // Determinism: stop swiper autoplay + reset to first slide, then pre-scroll to load lazy images.
      await page.evaluate(async () => {
        for (const el of document.querySelectorAll('.swiper')) {
          const sw = el.swiper; if (!sw) continue;
          try { sw.autoplay && sw.autoplay.stop(); sw.params.loop ? sw.slideToLoop(0, 0) : sw.slideTo(0, 0); } catch {}
        }
        const h = document.documentElement.scrollHeight;
        for (let y = 0; y <= h; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
        window.scrollTo(0, 0);
      });
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(800);

      if (vp.name === '1440') {
        entry.finalUrl = page.url();
        entry.title = await page.title();
        entry.imgCount = await page.locator('img').count();
        entry.linkCount = await page.locator('a[href]').count();
        entry.headings = await page.locator('h1, h2').allTextContents().then((arr) =>
          arr.map((t) => t.trim()).filter(Boolean)
        );
        entry.httpStatus = resp ? resp.status() : null;

        entry.styles.bodyBackgroundColor = await page.evaluate(() =>
          getComputedStyle(document.body).backgroundColor
        ).catch(() => null);
        entry.styles.navBackgroundColor = await page.evaluate(() => {
          const el = document.querySelector('nav, header');
          return el ? getComputedStyle(el).backgroundColor : null;
        }).catch(() => null);
        entry.styles.primaryButtonColor = await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button'));
          const target = buttons.find((b) =>
            /sign in|login|log in|get started/i.test(b.textContent || '')
          );
          return target ? getComputedStyle(target).backgroundColor : null;
        }).catch(() => null);
      }

      const fileName = `${def.slug}-${vp.name}.png`;
      await page.screenshot({ path: path.join(outDir, fileName), fullPage: true });
    } catch (e) {
      entry.error = entry.error || String(e && e.message ? e.message : e);
    } finally {
      entry.consoleErrors.push(...consoleErrors);
      await context.close();
    }
  }

  manifest.pages.push(entry);
}

async function main() {
  const browser = await chromium.launch();
  const manifest = { baseUrl, capturedAt: new Date().toISOString(), pages: [] };

  try {
    // Prefer fixed movie/series ids (stable slugs matching the committed
    // baseline); fall back to click-through discovery from the popular
    // lists only if a fixed page doesn't resolve.
    const movieDetail = await resolveDetailPage(browser, {
      label: 'movie',
      fixedPath: `/movies/${MOVIE_DETAIL_ID}`,
      fixedSlug: `movies-${MOVIE_DETAIL_ID}`,
      listPath: '/movies?list=popular',
      hrefPrefix: '/movies/',
    });
    const seriesDetail = await resolveDetailPage(browser, {
      label: 'series',
      fixedPath: `/series/${SERIES_DETAIL_ID}`,
      fixedSlug: `series-${SERIES_DETAIL_ID}`,
      listPath: '/series?list=popular',
      hrefPrefix: '/series/',
    });

    const pagesToShoot = [...STATIC_PAGES];
    if (movieDetail) {
      pagesToShoot.push(movieDetail);
    } else {
      manifest.pages.push({
        slug: 'movie-detail',
        requestedPath: `/movies/${MOVIE_DETAIL_ID} (fixed), /movies?list=popular (discovery fallback)`,
        error: 'Could not resolve a movie detail page from the fixed id or discovery fallback',
      });
    }
    if (seriesDetail) {
      pagesToShoot.push(seriesDetail);
    } else {
      manifest.pages.push({
        slug: 'series-detail',
        requestedPath: `/series/${SERIES_DETAIL_ID} (fixed), /series?list=popular (discovery fallback)`,
        error: 'Could not resolve a series detail page from the fixed id or discovery fallback',
      });
    }
    pagesToShoot.push({ slug: 'people-287', path: '/people/287' });
    pagesToShoot.push({ slug: 'series-1399-season-1', path: '/series/1399/season/1' });
    pagesToShoot.push({
      slug: 'series-1399-season-1-episode-1',
      path: '/series/1399/season/1/episode/1',
    });
    pagesToShoot.push({ slug: 'movies-genre-28', path: '/movies/genre/28' });
    pagesToShoot.push({ slug: 'series-genre-18', path: '/series/genre/18' });
    pagesToShoot.push({ slug: 'movies-634649', path: '/movies/634649' });
    pagesToShoot.push({ slug: 'keywords-9715', path: '/keywords/9715' });
    pagesToShoot.push({ slug: 'networks-213', path: '/networks/213' });

    for (const def of pagesToShoot) {
      await capturePage(browser, def, manifest);
    }
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const errorCount = manifest.pages.filter((p) => p.error).length;
  console.log(`Captured ${manifest.pages.length} pages (${errorCount} with errors) to ${outDir}`);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
