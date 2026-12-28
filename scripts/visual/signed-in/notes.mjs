// Private notes, signed in: "Your note" on a movie page (add, failed save, too long, edit, a save refused
// because the note was changed in another tab, saves that follow each other in one tab, delete), the avatar
// menu entry and /notes with its search.
// Writes only through the UI, on one title no other module uses, and deletes that note in `finally` even when
// a check failed.
const MOVIE = '/movies/13'; // Forrest Gump
const TITLE = 'Forrest Gump';

export default async function notes({ page, base, test }) {
  const T = 20000;
  const stamp = `e2e-${Date.now()}`;
  const first = `${stamp} 100%_sure\n<b>second line</b>`;
  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
  };
  const button = (name) => page.getByRole('button', { name, exact: true });
  const box = () => page.getByRole('textbox', { name: 'Your note', exact: true });
  // The section in either closed state, once its query has loaded; true when there is a note.
  const hasNote = async () => {
    await page.getByRole('button', { name: /^(Add a note|Edit your note)$/ }).waitFor({ timeout: T });
    return (await button('Edit your note').count()) > 0;
  };
  const isSetNote = (q) => q.method() === 'POST' && !!q.headers()['next-action'] && (q.postData() ?? '').includes('"body"');
  // Arm the wait for the setNote POST, then act.
  const withSave = async (action) => {
    const done = page.waitForResponse((r) => isSetNote(r.request()), { timeout: 15000 });
    done.catch(() => {}); // avoid an unhandled rejection if action() throws first
    await action();
    const res = await done;
    if (res.status() !== 200) throw new Error(`setNote answered ${res.status()}`);
  };
  const focused = (name) =>
    page.waitForFunction((n) => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent) === n, name, { timeout: 5000 });
  const remove = async () => {
    await button('Edit your note').click();
    await button('Delete note').click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete your note?' });
    await withSave(() => dialog.getByRole('button', { name: 'Delete', exact: true }).click());
    await button('Add a note').waitFor({ timeout: 10000 });
  };
  const row = () => page.locator('li').filter({ has: page.locator(`a[href="${MOVIE}"]`) });

  try {
    await test('notes: a failed save keeps the text; saving it then survives a reload, as plain text', async () => {
      await open(MOVIE);
      if (await hasNote()) await remove(); // left by an aborted run
      await button('Add a note').click();
      await focused('Your note');
      await box().fill(first);
      // Answered here instead of by the server: a 500 for setNote only (aborting would log a console error).
      const fail = (route) => (isSetNote(route.request()) ? route.fulfill({ status: 500, body: '' }) : route.fallback());
      await page.route('**' + MOVIE, fail);
      await button('Save').click();
      await page.getByText('Could not save. Try again.').first().waitFor({ timeout: 10000 });
      await page.unroute('**' + MOVIE, fail);
      if ((await box().inputValue()) !== first) throw new Error('the failed save changed the text');
      // Leave client-side and come back: the draft is still in the editor.
      await page.locator('a[href^="/people/"]').first().click();
      await page.waitForURL((u) => u.pathname.startsWith('/people/'), { timeout: T });
      await page.goBack();
      await box().waitFor({ timeout: T });
      if ((await box().inputValue()) !== first) throw new Error('leaving the page lost the draft');
      await withSave(() => button('Save').click());
      await focused('Edit your note');
      await open(MOVIE);
      if (!(await hasNote())) throw new Error('no note after a reload');
      const shown = await page.locator('section').filter({ has: button('Edit your note') }).locator('p').innerText();
      if (shown !== first) throw new Error(`shown as ${JSON.stringify(shown)}`);
      return 'text kept after a 500 and after leaving the page, saved, reloaded with its line break and literal <b>';
    });

    await test('notes: past 2000 characters says so and sends nothing; Cancel restores the note', async () => {
      await button('Edit your note').click();
      await box().fill('a'.repeat(2001));
      await page.getByText('Notes can be up to 2000 characters.', { exact: true }).waitFor({ timeout: 5000 });
      let sent = 0;
      const count = (q) => { if (isSetNote(q)) sent++; };
      page.on('request', count);
      await button('Save').click();
      await page.waitForTimeout(500);
      page.off('request', count);
      if (sent) throw new Error('an over-long note was sent');
      if ((await box().inputValue()).length !== 2001) throw new Error('the text was cut');
      await button('Cancel').click();
      await page.getByText(stamp).waitFor({ timeout: 5000 });
      return 'refused in place, nothing sent';
    });

    await test('notes: the section adds no horizontal overflow at 390', { width: 390, height: 844 }, async () => {
      await button('Edit your note').click();
      await box().waitFor({ timeout: 5000 });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await button('Cancel').click();
      if (over > 0) throw new Error(`${over}px of horizontal overflow`);
      return 'editor open, no overflow';
    });

    await test('notes: the avatar menu opens /notes client-side, with the note listed', async () => {
      await open('/');
      await page.locator('nav button').filter({ has: page.locator('img[alt="E2E Tester"], :text-is("ET")') }).first().click();
      const item = page.getByRole('menuitem', { name: 'Notes', exact: true });
      await item.waitFor({ timeout: 5000 });
      await page.evaluate(() => { window.__marker = 'alive'; });
      await item.click();
      await page.waitForURL((u) => u.pathname === '/notes', { timeout: T });
      await row().waitFor({ timeout: T });
      if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('Notes did a full page load');
      const text = await row().innerText();
      if (!text.includes(TITLE) || !text.includes(first) || !/Edited \w+ \d+, \d{4}/.test(text)) throw new Error('row is missing its title, text or date');
      return 'listed with title, text and date';
    });

    await test('notes: search matches the text ignoring case with % and _ literal; no match; clear; past the end', async () => {
      const search = page.getByRole('searchbox', { name: 'Search your notes' });
      const find = async (q) => {
        await search.fill(q);
        await search.press('Enter');
        await page.waitForURL((u) => u.pathname === '/notes' && u.searchParams.get('q') === q, { timeout: T });
      };
      await find(`${stamp.toUpperCase()} 100%_SURE`);
      await row().waitFor({ timeout: T });
      // As wildcards, both of these would match.
      for (const q of [`${stamp}%sure`, `${stamp}_100`]) {
        await find(q);
        await page.getByText(`No notes match “${q}”.`, { exact: true }).waitFor({ timeout: T });
      }
      await button('Clear search').click();
      await page.waitForURL((u) => u.pathname === '/notes' && !u.search, { timeout: T });
      await row().waitFor({ timeout: T });
      await open(`/notes?q=${stamp}&page=99`);
      const url = new URL(page.url());
      if (url.searchParams.has('page') || url.searchParams.get('q') !== stamp) throw new Error(`past the end: ${url.pathname}${url.search}`);
      return 'literal, case-insensitive; cleared; page 99 -> page 1 with q kept';
    });

    await test('notes: a save over a note changed in another tab is refused and shows it; Enter again writes nothing; "Save mine anyway" then wins', async () => {
      const mine = `${stamp} mine`;
      const theirs = `${stamp} theirs\nsaved in the other tab`;
      await open(MOVIE);
      if (!(await hasNote())) throw new Error('the note is gone already');
      await button('Edit your note').click();
      await box().fill(mine);
      // A second tab of the same session opens the note after this editor did, and saves first.
      const other = await page.context().newPage();
      try {
        await other.goto(base + MOVIE, { waitUntil: 'load' });
        await other.getByRole('button', { name: 'Edit your note', exact: true }).click({ timeout: T });
        await other.getByRole('textbox', { name: 'Your note', exact: true }).fill(theirs);
        await other.getByRole('button', { name: 'Save', exact: true }).click();
        // The editor closes only on a confirmed save.
        await other.getByRole('button', { name: 'Edit your note', exact: true }).waitFor({ timeout: T });
      } finally {
        await other.close();
      }
      await withSave(() => button('Save').click());
      const said = page.getByRole('status').filter({ hasText: 'This note was changed somewhere else after you opened it' });
      await said.waitFor({ timeout: 10000 });
      if ((await box().inputValue()) !== mine) throw new Error('the refused save changed the text');
      const shown = await page.locator('form').filter({ has: box() }).locator('p[dir="auto"]').innerText();
      if (shown !== theirs) throw new Error(`the other version is shown as ${JSON.stringify(shown)}`);
      if (await button('Save').count() || await button('Cancel').count()) throw new Error('Save or Cancel is still offered');
      await button('Discard mine').waitFor({ timeout: 5000 });
      // Save became "Save mine anyway" under the click, so the focus is on the message now: Enter again
      // (a second press, a held key) must not save over what the other tab wrote.
      await page.waitForFunction(() => document.activeElement?.parentElement?.getAttribute('role') === 'status', null, { timeout: 5000 });
      let sent = 0;
      const count = (q) => { if (isSetNote(q)) sent++; };
      page.on('request', count);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      page.off('request', count);
      if (sent) throw new Error('Enter right after the refusal sent a save');
      // The message is the announcement. A toast would still be up by now (it stays 4 s), and it is an alert
      // that says "Try again" where the choice is "Save mine anyway".
      if (await page.getByText('Could not save. Try again.').count()) throw new Error('the refusal also fired the "Could not save" toast');
      // The choice is one Tab away, and works from the keyboard.
      await page.keyboard.press('Tab');
      await focused('Save mine anyway');
      await withSave(() => page.keyboard.press('Enter'));
      await focused('Edit your note');
      await open(MOVIE);
      if (!(await hasNote())) throw new Error('no note after a reload');
      const stored = await page.locator('section').filter({ has: button('Edit your note') }).locator('p').innerText();
      if (stored !== mine) throw new Error(`stored as ${JSON.stringify(stored)}`);
      return 'refused with the text kept, the other tab\'s note shown, the focus on the message and no toast; Enter sent nothing; Tab, Enter saved with the version received; reloaded as mine';
    });

    await test('notes: saves that follow each other in one tab are never refused (edit, edit, delete, add, edit)', async () => {
      // No reload in between: each save sends the version the one before it answered, so this fails when
      // that answer is not exactly what the database stored.
      const refused = page.getByRole('status').filter({ hasText: 'somewhere else after you opened it' });
      const save = async (text) => {
        await box().fill(text);
        await withSave(() => button('Save').click());
        // The editor closes on a save and stays open, with the message, on a refusal.
        await button('Edit your note').or(refused).first().waitFor({ timeout: 10000 });
        if (await refused.count()) throw new Error(`${JSON.stringify(text)} was refused as changed somewhere else`);
      };
      await open(MOVIE);
      if (!(await hasNote())) throw new Error('the note is gone already');
      await button('Edit your note').click();
      await save(`${stamp} second`); // an edit, with the version the page loaded
      await button('Edit your note').click();
      await save(`${stamp} third`); // an edit, with the version an edit answered
      await remove(); // a delete, with the version an edit answered
      await button('Add a note').click();
      await save(`${stamp} fourth`); // a first note
      await button('Edit your note').click();
      await save(`${stamp} fifth`); // an edit, with the version a first note answered
      await open(MOVIE);
      if (!(await hasNote())) throw new Error('no note after a reload');
      const stored = await page.locator('section').filter({ has: button('Edit your note') }).locator('p').innerText();
      if (stored !== `${stamp} fifth`) throw new Error(`stored as ${JSON.stringify(stored)}`);
      return 'five saves in a row, each with the version the last one answered, none refused; reloaded as the last';
    });

    await test('notes: Delete note removes it from the title and from /notes', async () => {
      await open(MOVIE);
      if (!(await hasNote())) throw new Error('the note is gone already');
      await remove();
      await focused('Add a note');
      await open('/notes');
      await page.getByRole('heading', { level: 1, name: 'Your notes', exact: true }).waitFor({ timeout: T });
      if (await row().count()) throw new Error('still listed on /notes');
      return 'confirmed, deleted, focus on "Add a note"';
    });
  } finally {
    // Best effort: a cleanup error is logged and must not replace the real failure.
    try {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await open(MOVIE);
      if (await hasNote()) await remove();
    } catch (e) {
      console.warn(`notes: cleanup failed: ${e?.message ?? e}`);
    }
  }
}
