// Draws the site's share image, public/share.png: the wave mark from src/app/icon.svg over the name, on
// the dark page colour, 1200x630 (the size link previews ask for). No tagline, so the one file serves
// both languages. Run it again when the mark, the name or the page colour changes, and commit the file.
// Usage: node scripts/visual/share-image.mjs   (from the repository root; no server needed)
//
// The name is set in the system's UI font (the site's Inter is fetched by next/font at build time and is
// not a file in the repository), so a run on another system draws it in that system's font.
// src/lib/metadata.ts (SHARE_IMAGE_PATH, SHARE_IMAGE_SIZE) names the file; a unit test there reads its
// size, so a change of WIDTH or HEIGHT here must be made there too.
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const WIDTH = 1200;
const HEIGHT = 630;
const PAGE = '#18181b'; // --page in the dark theme (src/app/globals.css). The icon's tile is the same colour, so only the wave shows.
const OUT = fileURLToPath(new URL('../../public/share.png', import.meta.url));

// The icon is a 32x32 tile; the wave (its 4px stroke and round caps included) fills x 4-28, y 8-24.
const icon = readFileSync(new URL('../../src/app/icon.svg', import.meta.url), 'utf8');
const mark = icon.replace('viewBox="0 0 32 32"', 'viewBox="4 8 24 16"');
if (mark === icon) throw new Error('src/app/icon.svg no longer has viewBox="0 0 32 32": update the crop in share-image.mjs');

// Mark over name, both inside the middle 630px, so a preview cropped to a square loses nothing.
const html = `<!doctype html>
<meta charset="utf-8">
<style>
  html, body { margin: 0; }
  body { width: ${WIDTH}px; height: ${HEIGHT}px; background: ${PAGE}; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  svg { width: 270px; height: 180px; margin-bottom: 44px; }
  h1 { margin: 0; color: #fff; font: 700 96px/1 system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; letter-spacing: -0.02em; white-space: nowrap; }
</style>
${mark}
<h1>Watch Wave</h1>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  await page.setContent(html);
  const name = await page.locator('h1').boundingBox();
  if (name.width > HEIGHT) throw new Error(`the name is ${Math.round(name.width)}px wide: it must fit the middle ${HEIGHT}px`);
  await page.screenshot({ path: OUT, type: 'png' });
} finally {
  await browser.close();
}
console.log(`${OUT}: ${WIDTH}x${HEIGHT}, ${(statSync(OUT).size / 1024).toFixed(1)} KB`);
