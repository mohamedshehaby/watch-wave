// Custom lists, signed in: the hero "Add to list" popover, /lists, /lists/[id] and sharing (/l/<token>).
// The RTL tests stub HeroUI's Popover and AlertDialog, so this is the only coverage of the real overlays.
// Every list it makes is named with PREFIX and deleted in `finally`, even when a check failed.
const MOVIE = '/movies/969681';
const PREFIX = 'e2e list ';
const NAME = `${PREFIX}${Date.now()}`;
const RENAMED = `${NAME} renamed`;
const UNKNOWN_CUID = 'cjld2cjxh0000qzrmn831i7rn';
const SHARED_PATH = /^\/l\/[A-Za-z0-9_-]{43}$/;

export default async function lists({ page, base, test }) {
  const trigger = () => page.getByRole('button', { name: /^(Add to list|In \d+ lists?\. Change lists)$/ });
  const dialog = () => page.getByRole('dialog', { name: 'Your lists', exact: true });
  const box = (name) => dialog().getByRole('checkbox', { name, exact: true });
  let listId = null;
  let sharedLink = null; // the list's current public link, once sharing is on
  // "Add to list" -> 0, "In N list(s). Change lists" -> N; and back.
  const membership = (label) => Number(/^In (\d+) lists?\./.exec(label ?? '')?.[1] ?? 0);
  const memberLabel = (n) => (n === 0 ? 'Add to list' : `In ${n} ${n === 1 ? 'list' : 'lists'}. Change lists`);

  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    return res;
  };
  const openOk = async (path) => {
    const res = await open(path);
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
  };
  // Arm the wait for the server-action POST whose body carries every `needle` before acting, then act.
  // getListsForTitle / getCurrentUser are next-action POSTs too, but carry neither a name nor "member".
  const withAction = async (needles, action) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && !!q.headers()['next-action'] && needles.every((n) => body.includes(n));
    }, { timeout: 15000 });
    done.catch(() => {}); // avoid an unhandled rejection if action() throws first
    await action();
    const res = await done;
    if (res.status() !== 200) throw new Error(`action ${needles.join(' ')} answered ${res.status()}`);
  };
  const openPopover = async () => {
    await openOk(MOVIE);
    await trigger().first().waitFor({ timeout: 15000 });
    await trigger().first().click();
    await dialog().waitFor({ timeout: 5000 });
  };
  // HeroUI's checkbox input is visually hidden; click its label text, as a user would.
  const toggle = async (name, member) => {
    await withAction([`"member":${member}`, listId], () => dialog().getByText(name, { exact: true }).click());
    const want = member;
    await page.waitForFunction(
      ([n, w]) => {
        const input = [...document.querySelectorAll('[role="dialog"] input[type="checkbox"]')].find((i) => i.closest('label')?.textContent?.includes(n));
        return input && input.checked === w;
      },
      [name, want],
      { timeout: 10000 },
    );
  };
  // Sharing lives on /lists/[id]. HeroUI's switch input is visually hidden, so click its label text.
  const shareSwitch = () => page.getByRole('switch', { name: 'Share with a link', exact: true });
  const shareField = () => page.getByLabel('Share link', { exact: true });
  const shareOn = async () => {
    await withAction(['"enabled":true', listId], () => page.getByText('Share with a link', { exact: true }).click());
    await shareField().waitFor({ timeout: 10000 });
    const link = await shareField().inputValue();
    const u = new URL(link);
    if (u.origin !== new URL(base).origin || !SHARED_PATH.test(u.pathname) || u.search) throw new Error(`share link ${link}`);
    if (!(await shareSwitch().isChecked())) throw new Error('switch is off after sharing');
    return link;
  };
  // A fresh browser context has no cookies: a signed-out stranger.
  const asStranger = async (fn) => {
    const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
    try {
      return await fn(await ctx.newPage());
    } finally {
      await ctx.close();
    }
  };
  const strangerStatus = (url) => asStranger(async (p) => (await p.goto(url, { waitUntil: 'load' })).status());

  const deleteVia = async (id) => {
    await openOk(`/lists/${id}`);
    await page.getByRole('button', { name: 'Delete list', exact: true }).click();
    const confirm = page.getByRole('alertdialog');
    await confirm.waitFor({ timeout: 5000 });
    await withAction([id], () => confirm.getByRole('button', { name: 'Delete', exact: true }).click());
    await page.waitForURL((u) => u.pathname === '/lists', { timeout: 15000 });
  };

  try {
    await test('lists: hero trigger opens the "Your lists" popover', async () => {
      await openPopover();
      await dialog().getByLabel('New list', { exact: true }).waitFor({ timeout: 5000 });
      await dialog().getByRole('link', { name: 'Manage lists', exact: true }).waitFor({ timeout: 5000 });
      await page.keyboard.press('Escape');
      await dialog().waitFor({ state: 'hidden', timeout: 5000 });
      return 'dialog with the New list field and Manage lists link; Escape closes it';
    });

    await test('lists: "New list" in the popover creates the list with the movie in it', async () => {
      await openPopover();
      await dialog().getByLabel('New list', { exact: true }).fill(NAME);
      await withAction([`"name":"${NAME}"`, '"add"'], () => dialog().getByRole('button', { name: 'Create', exact: true }).click());
      await box(NAME).waitFor({ state: 'attached', timeout: 10000 });
      if (!(await box(NAME).isChecked())) throw new Error('new list is not checked');
      await page.getByRole('button', { name: /^In \d+ lists?\. Change lists$/ }).waitFor({ timeout: 10000 });
      await page.keyboard.press('Escape');
      // Persisted: a fresh load reads it back from the server.
      await openPopover();
      await box(NAME).waitFor({ state: 'attached', timeout: 10000 });
      if (!(await box(NAME).isChecked())) throw new Error('list not checked after reload');
      await page.keyboard.press('Escape');
      return 'created, checked, still checked after reload';
    });

    await test('lists: /lists shows the list and its card opens /lists/[id] with the movie', async () => {
      await openOk('/lists');
      const h1 = (await page.locator('main h1, h1').first().textContent())?.trim();
      if (h1 !== 'Your lists') throw new Error(`h1 is "${h1}"`);
      const card = page.getByRole('link', { name: new RegExp(`^${NAME}`) });
      await card.waitFor({ timeout: 15000 });
      const text = await card.textContent();
      if (!/1 title\b/.test(text ?? '')) throw new Error(`card text "${text}" does not say 1 title`);
      const href = await card.getAttribute('href');
      const m = /^\/lists\/([^/?#]+)$/.exec(href ?? '');
      if (!m) throw new Error(`card href ${href}`);
      listId = m[1];
      await card.click();
      await page.waitForURL((u) => u.pathname === href, { timeout: 15000 });
      await page.getByRole('heading', { level: 1, name: NAME, exact: true }).waitFor({ timeout: 15000 });
      await page.locator(`a[href="${MOVIE}"]`).first().waitFor({ timeout: 15000 });
      return `card "1 title" -> ${href}, h1 and movie link present`;
    });

    await test('lists: a page past the end redirects to the last page', async () => {
      if (!listId) throw new Error('no list id from the previous check');
      await openOk(`/lists/${listId}?page=5`);
      const u = new URL(page.url());
      if (u.pathname !== `/lists/${listId}` || u.search !== '') throw new Error(`landed on ${u.pathname}${u.search}`);
      return `?page=5 -> ${u.pathname}`;
    });

    await test('lists: rename updates the heading; a case-only duplicate is refused', async () => {
      if (!listId) throw new Error('no list id');
      await openOk(`/lists/${listId}`);
      const field = page.getByLabel('List name', { exact: true });
      await field.fill(RENAMED);
      await withAction([`"name":"${RENAMED}"`, listId], () => page.getByRole('button', { name: 'Rename', exact: true }).click());
      await page.getByRole('heading', { level: 1, name: RENAMED, exact: true }).waitFor({ timeout: 15000 });
      // Create a list whose name differs only in case: the unique key ignores case.
      await openOk('/lists');
      await page.getByLabel('New list', { exact: true }).fill(RENAMED.toUpperCase());
      await withAction([`"name":"${RENAMED.toUpperCase()}"`], () => page.getByRole('button', { name: 'Create', exact: true }).click());
      await page.getByText('You already have a list with that name.', { exact: true }).waitFor({ timeout: 10000 });
      return 'renamed; upper-cased duplicate refused';
    });

    await test('lists: unchecking in the hero removes the movie; checking adds it back', async () => {
      if (!listId) throw new Error('no list id');
      await openPopover();
      // The trigger's label carries the membership count; removing must take exactly one off it.
      const before = membership(await trigger().first().getAttribute('aria-label'));
      if (before < 1) throw new Error(`trigger says ${before} lists before unchecking`);
      await toggle(RENAMED, false);
      await page.getByRole('button', { name: memberLabel(before - 1), exact: true }).waitFor({ timeout: 10000 });
      await page.keyboard.press('Escape');
      await openOk(`/lists/${listId}`);
      await page.getByText(/^This list is empty\./).waitFor({ timeout: 15000 });
      await openPopover();
      await toggle(RENAMED, true);
      await page.keyboard.press('Escape');
      await openOk(`/lists/${listId}`);
      await page.locator(`a[href="${MOVIE}"]`).first().waitFor({ timeout: 15000 });
      return 'removed (list empty), re-added (movie listed)';
    });

    await test('lists: sharing on gives a link a signed-out stranger can open, read-only and anonymous', async () => {
      if (!listId) throw new Error('no list id');
      await openOk('/profiles');
      const owner = (await page.getByLabel('Name', { exact: true }).inputValue()).trim();
      if (!owner) throw new Error('could not read the owner name from /profiles');
      await openOk(`/lists/${listId}`);
      if (await shareSwitch().isChecked()) throw new Error('a new list is already shared');
      if (await shareField().count()) throw new Error('share link shown while sharing is off');
      sharedLink = await shareOn();
      return asStranger(async (p) => {
        // No retry: the owner's pages above already woke the database, so a 500 here is a real failure
        // (e.g. the list_share_token migration missing) and must not be masked.
        const res = await p.goto(sharedLink, { waitUntil: 'load' });
        if (res.status() !== 200) throw new Error(`shared link answered ${res.status()} on the first visit (no retry)`);
        const h = res.headers();
        if (!/noindex/.test(h['x-robots-tag'] ?? '')) throw new Error(`X-Robots-Tag ${h['x-robots-tag']}`);
        if (h['referrer-policy'] !== 'no-referrer') throw new Error(`Referrer-Policy ${h['referrer-policy']}`);
        await p.getByRole('heading', { level: 1, name: RENAMED, exact: true }).waitFor({ timeout: 15000 });
        const title = await p.title();
        if (title !== `${RENAMED} | Watch Wave`) throw new Error(`title "${title}"`);
        const robots = await p.locator('meta[name="robots"]').evaluateAll((ms) => ms.map((m) => m.getAttribute('content')));
        if (!robots.some((c) => /noindex/.test(c ?? ''))) throw new Error(`robots meta ${JSON.stringify(robots)}`);
        await p.locator(`a[href="${MOVIE}"]`).first().waitFor({ timeout: 15000 });
        await p.getByText('1 title · A list on Watch Wave', { exact: true }).waitFor({ timeout: 5000 });
        // Read-only: no list, favorite, rating, watch-status or Remove control, and no way back to the owner's page.
        const controls = await p
          .getByRole('button', { name: /^(Add to list|In \d+ lists?\. Change lists|Add to favorites|Remove from favorites|Remove .+ from this list|Add to watchlist|Mark as watched)$/ })
          .count();
        if (controls) throw new Error(`${controls} library controls on the shared page`);
        if (await p.getByRole('link', { name: 'Edit list', exact: true }).count()) throw new Error('Edit list shown to a stranger');
        // Nothing about the owner anywhere in the response (HTML and the inline RSC payload).
        const body = await res.text();
        for (const secret of [owner, listId]) if (body.includes(secret)) throw new Error('owner name or list id in the shared page');
        return `200 "${title}", movie card, noindex, no-referrer, no controls, no owner name or list id`;
      });
    });

    await test('lists: the owner sees an Edit list link on the shared page; /lists marks the list Shared', async () => {
      if (!listId || !sharedLink) throw new Error('no shared list');
      // Not openOk: its retry on a 500 would mask a broken shared route.
      const res = await page.goto(sharedLink, { waitUntil: 'load' });
      if (res.status() !== 200) throw new Error(`owner's visit to the shared link answered ${res.status()} (no retry)`);
      const edit = page.getByRole('link', { name: 'Edit list', exact: true });
      await edit.waitFor({ timeout: 15000 });
      if ((await edit.getAttribute('href')) !== `/lists/${listId}`) throw new Error(`Edit list -> ${await edit.getAttribute('href')}`);
      if (await page.getByRole('button', { name: /^(Add to favorites|Remove from favorites)$/ }).count()) throw new Error('heart on a shared card');
      await openOk('/lists');
      const card = page.getByRole('link', { name: new RegExp(`^${NAME}`) });
      await card.waitFor({ timeout: 15000 });
      if (!/Shared/.test((await card.textContent()) ?? '')) throw new Error('no Shared chip on the card');
      return 'Edit list -> private page; Shared chip on /lists';
    });

    await test('lists: turning sharing off asks first, then the link is a 404', async () => {
      if (!listId || !sharedLink) throw new Error('no shared list');
      await openOk(`/lists/${listId}`);
      await page.getByText('Share with a link', { exact: true }).click();
      const confirm = page.getByRole('alertdialog');
      await confirm.waitFor({ timeout: 5000 });
      await withAction(['"enabled":false', listId], () => confirm.getByRole('button', { name: 'Stop sharing', exact: true }).click());
      await shareField().waitFor({ state: 'detached', timeout: 10000 });
      if (await shareSwitch().isChecked()) throw new Error('switch still on');
      const status = await strangerStatus(sharedLink);
      if (status !== 404) throw new Error(`revoked link returned ${status}`);
      return 'confirmed; field gone; old link 404';
    });

    await test('lists: turning sharing on again gives a new link; the old one stays a 404', async () => {
      if (!listId || !sharedLink) throw new Error('no shared list');
      const old = sharedLink;
      await openOk(`/lists/${listId}`);
      sharedLink = await shareOn();
      if (sharedLink === old) throw new Error('same link after off and on');
      const [oldStatus, newStatus] = [await strangerStatus(old), await strangerStatus(sharedLink)];
      if (oldStatus !== 404 || newStatus !== 200) throw new Error(`old ${oldStatus}, new ${newStatus}`);
      return 'new link 200, old link 404';
    });

    await test('lists: Remove on the list page takes the movie out', async () => {
      if (!listId) throw new Error('no list id');
      await openOk(`/lists/${listId}`);
      const remove = page.getByRole('button', { name: /^Remove .+ from this list$/ }).first();
      await withAction(['"member":false', listId], () => remove.click());
      await page.getByText(/^This list is empty\./).waitFor({ timeout: 15000 });
      return 'list empty after Remove';
    });

    await test('lists: popover and its trigger fit a 390px viewport', { width: 390, height: 844 }, async () => {
      await openPopover();
      const b = await dialog().boundingBox();
      if (!b) throw new Error('dialog has no bounding box');
      if (b.x < 0 || b.x + b.width > 390) throw new Error(`dialog spans x=${b.x}..${b.x + b.width}`);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      if (sw > 390) throw new Error(`scrollWidth ${sw} > 390`);
      await page.keyboard.press('Escape');
      // Overlap with sibling hero controls is hero-layout.mjs's job; here only the trigger's own bounds.
      const t = await trigger().first().boundingBox();
      if (!t) throw new Error('trigger has no bounding box');
      if (t.x < 0 || t.x + t.width > 390) throw new Error(`trigger spans x=${t.x}..${t.x + t.width}`);
      return `dialog x=${Math.round(b.x)} w=${Math.round(b.width)}, trigger on screen, scrollWidth ${sw}`;
    });

    await test('lists: unknown or malformed list ids are a real 404', async () => {
      for (const path of [`/lists/${UNKNOWN_CUID}`, '/lists/not-a-cuid']) {
        const res = await open(path);
        if (res.status() !== 404) throw new Error(`${path} returned ${res.status()}`);
      }
      return 'both 404';
    });

    await test('lists: Delete list confirms, returns to /lists, and the id 404s afterwards', async () => {
      if (!listId) throw new Error('no list id');
      const id = listId;
      await deleteVia(id);
      listId = null;
      await page.getByRole('heading', { level: 1, name: 'Your lists', exact: true }).waitFor({ timeout: 15000 });
      if (await page.getByRole('link', { name: new RegExp(`^${NAME}`) }).count()) throw new Error('deleted list still on /lists');
      const res = await open(`/lists/${id}`);
      if (res.status() !== 404) throw new Error(`deleted list returned ${res.status()}`);
      // Deleting a shared list kills its link too.
      if (sharedLink && (await strangerStatus(sharedLink)) !== 404) throw new Error('deleted list\'s shared link still answers');
      return `deleted; gone from /lists; 404${sharedLink ? '; shared link 404' : ''}`;
    });
  } finally {
    // Delete every list this run (or an earlier crashed run) left behind.
    try {
      await open('/lists');
      const hrefs = await page
        .getByRole('link', { name: new RegExp(`^${PREFIX}`, 'i') })
        .evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      for (const href of hrefs) {
        const id = /^\/lists\/([^/?#]+)$/.exec(href ?? '')?.[1];
        if (!id) continue;
        try {
          await deleteVia(id);
        } catch (e) {
          console.log(`lists cleanup ${id}: ${e.message}`);
        }
      }
    } catch (e) {
      console.log(`lists cleanup: ${e.message}`);
    }
  }
}
