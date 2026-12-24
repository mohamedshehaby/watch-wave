// Account page checks for the seeded user (E2E Tester). Selectors mirror src/features/profiles/*.
// Rate limits (AUTH_LIMITS in src/lib/authTokens.ts): a full signed-in run makes 3 credentials sign-in
// attempts (the runner's, the sign-up's auto sign-in, the deleted account's retry) and 1 sign-up from one
// IP, against 30 per 15 min and 10 per hour. Keep it that way: an extra sign-up here costs harness runs.
import { randomBytes } from 'node:crypto';

export default async function accountChecks({ page, base, test }) {
  const main = page.locator('main');
  const saveName = async (name) => {
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    // The header <p> shows the server's name once the action and router.refresh() finish.
    await main.getByText(name, { exact: true }).first().waitFor({ timeout: 15000 });
  };

  await test('account: page shows the seeded user', async () => {
    let res = await page.goto(base + '/profiles', { waitUntil: 'load' });
    // A suspended Neon compute can answer the first query with 500 while it wakes; retry once.
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + '/profiles', { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`/profiles returned ${res.status()}`);
    const h1 = (await page.locator('h1').first().textContent())?.trim();
    if (h1 !== 'Account') throw new Error(`h1 is "${h1}"`);
    await main.getByText('E2E Tester', { exact: true }).first().waitFor({ timeout: 5000 });
    const want = { favorites: '/favorites', watchlist: '/watchlist', watched: '/watchlist?tab=watched', ratings: '/watchlist?tab=rated' };
    for (const [key, href] of Object.entries(want)) {
      const got = await page.getByTestId(`account-count-${key}`).getAttribute('href');
      if (got !== href) throw new Error(`account-count-${key} href is "${got}", want "${href}"`);
    }
    const emptySrc = await main.locator('img[src=""]').count();
    if (emptySrc) throw new Error(`${emptySrc} <img src=""> on the page`);
    await main.getByText('ET', { exact: true }).waitFor({ timeout: 5000 });
    // The seeded user is verified (seed-e2e-user.mjs sets emailVerified), so no banner.
    if (await main.getByText('Verify your email', { exact: true }).count()) throw new Error('verified user sees the verify-email banner');
    return 'name, 4 count links, initials ET, no empty img src, no verify banner';
  });

  await test('account: name edit persists', async () => {
    await page.goto(base + '/profiles', { waitUntil: 'load' });
    try {
      await saveName('E2E Renamed');
      await page.reload({ waitUntil: 'load' });
      const v = await page.getByLabel('Name', { exact: true }).inputValue();
      if (v !== 'E2E Renamed') throw new Error(`after reload name is "${v}"`);
    } finally {
      // Always put the seeded name back, even when the assertions above failed.
      await saveName('E2E Tester');
    }
    await page.reload({ waitUntil: 'load' });
    const v = await page.getByLabel('Name', { exact: true }).inputValue();
    if (v !== 'E2E Tester') throw new Error(`restored name is "${v}"`);
    return 'renamed, persisted across reload, restored';
  });

  await test('account: delete stays locked until the email is typed', async () => {
    await page.goto(base + '/profiles', { waitUntil: 'load' });
    await page.getByRole('button', { name: 'Delete account', exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog.waitFor({ timeout: 5000 });
    const confirm = dialog.getByRole('button', { name: 'Delete account', exact: true });
    if (!(await confirm.isDisabled())) throw new Error('confirm enabled before typing');
    await dialog.getByLabel('Type your email to confirm').fill('nope@example.invalid');
    if (!(await confirm.isDisabled())) throw new Error('confirm enabled for a wrong email');
    // The seeded user has a password, so the dialog asks for it too (a Google-only account sees no such field).
    await dialog.getByLabel('Current password', { exact: true }).waitFor({ timeout: 5000 });
    // HeroUI AlertDialog disables Escape on purpose (isKeyboardDismissDisabled defaults true), so Cancel is the way out.
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
    const res = await page.goto(base + '/profiles', { waitUntil: 'load' });
    if (res.status() !== 200) throw new Error(`/profiles returned ${res.status()}`);
    return 'locked, Cancel closed it, account intact';
  });

  const avatar = () =>
    page.locator('nav button').filter({ has: page.locator('img[alt="E2E Tester"], :text-is("ET")') }).first();

  await test('account: avatar menu has Account and Watchlist', async () => {
    await page.goto(base + '/', { waitUntil: 'load' });
    await avatar().click();
    await page.getByRole('menuitem', { name: 'Watchlist', exact: true }).waitFor({ timeout: 5000 });
    const account = page.getByRole('menuitem', { name: 'Account', exact: true });
    await account.waitFor({ timeout: 5000 });
    await account.click();
    await page.waitForURL((u) => u.pathname === '/profiles', { timeout: 15000 });
    return 'menu items present, Account -> /profiles';
  });

  // Tuner is a prebuilt bundle served from this origin, so the site-wide security headers apply to it.
  // A header that blocked its scripts or its session call would show as a console error (which fails
  // a check) or as a bounce to /auth.
  await test('account: the avatar button is named for the user, and Live TV (/tuner/) boots signed in', async () => {
    await page.goto(base + '/', { waitUntil: 'load' });
    const name = await avatar().getAttribute('aria-label');
    if (name !== 'Account menu for E2E Tester') throw new Error(`avatar button is named "${name}"`);
    const session = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/tuner/session', { timeout: 20000 });
    session.catch(() => {});
    const res = await page.goto(base + '/tuner/', { waitUntil: 'load' });
    if (res.status() !== 200) throw new Error(`/tuner/ returned ${res.status()}`);
    const answer = await session;
    if (answer.status() !== 200) throw new Error(`/api/tuner/session returned ${answer.status()}`);
    await page.waitForFunction(() => document.querySelector('#root')?.childElementCount > 0, null, { timeout: 15000 });
    await page.waitForTimeout(2000);
    if (new URL(page.url()).pathname !== '/tuner/') throw new Error(`Tuner left for ${new URL(page.url()).pathname}`);
    return 'named "Account menu for E2E Tester"; /tuner/ 200, session 200, app rendered and stayed';
  });

  await test('account: sign-up signs in, delete signs out', async () => {
    const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const p = await ctx.newPage();
      const email = `e2e-signup-${randomBytes(4).toString('hex')}@example.invalid`;
      const password = randomBytes(18).toString('base64url');
      await p.goto(base + '/auth', { waitUntil: 'load' });
      await p.getByRole('button', { name: 'Create account', exact: true }).click();
      try {
        await p.getByLabel('Name', { exact: true }).fill('E2E Signup');
        await p.getByLabel('Email', { exact: true }).fill(email);
        await p.getByLabel('Password', { exact: true }).fill(password);
      } catch {
        throw new Error('could not fill the sign-up form');
      }
      await p.getByRole('button', { name: 'Create Account', exact: true }).click();
      // Sign-up lands on the onboarding page; "Skip for now" writes nothing and loads the home page.
      await p.waitForURL((u) => u.pathname === '/welcome', { timeout: 20000 });
      await p.getByRole('heading', { level: 1, name: 'Welcome to Watch Wave', exact: true }).waitFor({ timeout: 10000 });
      await p.getByRole('button', { name: 'Save and continue', exact: true }).waitFor({ timeout: 20000 });
      await p.getByRole('button', { name: 'Skip for now', exact: true }).click();
      await p.waitForURL((u) => u.pathname === '/', { timeout: 20000 });
      await p.locator('nav button').filter({ has: p.locator('img[alt="E2E Signup"], :text-is("ES")') }).first().waitFor({ timeout: 10000 });
      if (await p.getByRole('link', { name: 'Sign In', exact: true }).count()) throw new Error('Sign In still shown after sign-up');

      await p.goto(base + '/profiles', { waitUntil: 'load' });
      // A brand-new credentials account is unverified until the emailed link is opened.
      await p.locator('main').getByText('Verify your email', { exact: true }).waitFor({ timeout: 10000 });
      await p.getByRole('button', { name: 'Resend verification email', exact: true }).waitFor({ timeout: 5000 });
      await p.getByRole('button', { name: 'Delete account', exact: true }).click();
      const dialog = p.getByRole('alertdialog');
      await dialog.getByLabel('Type your email to confirm').fill(email);
      const confirmDelete = dialog.getByRole('button', { name: 'Delete account', exact: true });
      if (!(await confirmDelete.isDisabled())) throw new Error('confirm enabled before the current password is typed');
      try {
        // Playwright's error text includes fill() arguments, i.e. the password, so never surface it.
        await dialog.getByLabel('Current password', { exact: true }).fill(password);
      } catch {
        throw new Error('could not fill the delete dialog');
      }
      await confirmDelete.click();
      await p.waitForURL((u) => u.pathname === '/', { timeout: 20000 });
      await p.getByRole('link', { name: 'Sign In', exact: true }).waitFor({ timeout: 10000 });
      const res = await ctx.request.get(base + '/profiles', { maxRedirects: 0 });
      if (res.status() !== 307) throw new Error(`signed-out /profiles returned ${res.status()}, want 307`);
      // The 307 only proves the cookie is gone; prove the row is gone by trying the same credentials again.
      const { csrfToken } = await (await ctx.request.get(base + '/api/auth/csrf')).json();
      const retry = await ctx.request.post(base + '/api/auth/callback/credentials', {
        form: { csrfToken, email, password, json: 'true' },
        maxRedirects: 0,
      });
      // Every credentials failure carries the one generic message (no account enumeration).
      if (retry.status() !== 401) throw new Error(`re-sign-in POST returned ${retry.status()}, want 401`);
      const retryUrl = String((await retry.json()).url ?? '');
      if (!retryUrl.includes('error=Invalid%20email%20or%20password')) throw new Error('re-sign-in error is not "Invalid email or password"');
      const session = await (await ctx.request.get(base + '/api/auth/session')).json();
      if (session && session.user) throw new Error('deleted account could still sign in');
      return 'signed up, landed signed in, verify banner shown, deleted, signed out, /profiles 307, re-sign-in refused';
    } finally {
      await ctx.close();
    }
  });
}
