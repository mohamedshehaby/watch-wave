// Signed-in behaviour checks. Usage: npm run visual:signed-in -- [baseUrl=http://localhost:3100]
// Signs in as the user seeded by seed-e2e-user.mjs, then runs every ./signed-in/*.mjs.
// Each module default-exports async ({ page, base, test }) => void; see README.
import { chromium } from 'playwright';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const base = process.argv[2] || 'http://localhost:3100';
const envFile = fileURLToPath(new URL('../../.env.e2e', import.meta.url));
const dir = fileURLToPath(new URL('./signed-in/', import.meta.url));

if (!existsSync(envFile)) {
  console.error('missing .env.e2e — run node --env-file=.env scripts/visual/seed-e2e-user.mjs');
  process.exit(1);
}
const creds = Object.fromEntries(
  readFileSync(envFile, 'utf8').split('\n').filter(Boolean).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i), l.slice(i + 1)];
  }),
);

if (!creds.E2E_EMAIL || !creds.E2E_PASSWORD) {
  console.error('.env.e2e is missing E2E_EMAIL or E2E_PASSWORD — delete it and re-run scripts/visual/seed-e2e-user.mjs');
  process.exit(1);
}

const files = readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort();
if (!files.length) {
  console.error('no checks found in scripts/visual/signed-in/');
  process.exit(1);
}

const D = { width: 1440, height: 900 };
const results = [];
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: D });
const page = await context.newPage();
let consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e)));

function record(name, status, detail) {
  // 404s for missing images/favicons are pre-existing noise, not app errors.
  const appErrors = consoleErrors.filter((t) => !/Failed to load resource/i.test(t));
  consoleErrors = [];
  results.push({ name, status, detail, consoleErrors: appErrors });
}

async function test(name, viewportOrFn, maybeFn) {
  const [viewport, fn] = maybeFn ? [viewportOrFn, maybeFn] : [D, viewportOrFn];
  consoleErrors = [];
  await page.setViewportSize(viewport);
  let status = 'PASS';
  let detail = '';
  try {
    detail = (await fn(page)) || '';
  } catch (e) {
    status = 'FAIL';
    detail = String(e && e.message ? e.message : e);
  }
  record(name, status, detail);
}

function report() {
  let failed = 0;
  for (const r of results) {
    const errs = r.consoleErrors.length ? ` | CONSOLE ERRORS(${r.consoleErrors.length}): ${r.consoleErrors.slice(0, 3).join(' ;; ')}` : '';
    if (r.status === 'FAIL' || r.consoleErrors.length) failed++;
    console.log(`${r.status === 'PASS' && !r.consoleErrors.length ? 'PASS' : 'FAIL'} ${r.name} -> ${r.detail}${errs}`);
  }
  console.log(`\n${results.length - failed}/${results.length} signed-in tests passed`);
  return failed;
}

// Playwright's error text includes fill() arguments, i.e. the password, so never surface it.
let signedIn = false;
try {
  await page.goto(base + '/auth', { waitUntil: 'networkidle' });
  await page.getByLabel('Email', { exact: true }).fill(creds.E2E_EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(creds.E2E_PASSWORD);
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await page.waitForURL((u) => u.pathname === '/', { timeout: 20000 });
  signedIn = true;
} catch {
  // fixed message on purpose
}
record('0. seeded user signs in and lands on /', signedIn ? 'PASS' : 'FAIL', signedIn ? 'signed in' : 'sign-in failed');

if (!signedIn) {
  await browser.close();
  report();
  process.exit(1);
}

for (const f of files) {
  try {
    const mod = await import(pathToFileURL(dir + f).href);
    await mod.default({ page, base, test });
  } catch (e) {
    // A module that throws outside test() must still fail the run.
    record(`${f} crashed`, 'FAIL', String(e && e.message ? e.message : e));
  }
}

await browser.close();
process.exit(report() ? 1 : 0);
