// The calendar feed, signed in: turn "Subscribe in your calendar" on at /upcoming, fetch the feed without a
// session, reset the link (the old one dies), turn it off (the link dies). Writes only through the UI and
// turns the feed off in `finally`. Needs migration 20261211120000_calendar_feed. Events are live TMDB data,
// so the file's structure is asserted, never its episodes.
const FEED_PATH = /^\/cal\/[A-Za-z0-9_-]{43}$/;
const LABEL = 'Subscribe in your calendar';

export default async function calendarChecks({ page, base, test }) {
  const T = 20000;
  // load, never networkidle; a waking Neon compute can answer the first request with 500, so retry once.
  const open = async () => {
    let res = await page.goto(base + '/upcoming', { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + '/upcoming', { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`/upcoming returned ${res.status()}`);
    await toggle().waitFor({ timeout: T });
  };
  const toggle = () => page.getByRole('switch', { name: LABEL });
  const field = () => page.getByLabel('Calendar link', { exact: true });
  const press = () => page.getByText(LABEL, { exact: true }).click();
  const confirm = async (heading, action) => {
    const dialog = page.getByRole('alertdialog');
    await dialog.getByText(heading, { exact: true }).waitFor({ timeout: 5000 });
    await dialog.getByRole('button', { name: action, exact: true }).click();
  };
  const link = async () => {
    const value = await field().inputValue();
    const u = new URL(value);
    if (u.origin !== new URL(base).origin || !FEED_PATH.test(u.pathname) || u.search || u.hash) {
      throw new Error('the calendar link is not <origin>/cal/<43 characters>');
    }
    return value;
  };
  // No cookies: the feed must answer to the link alone. The link itself is never printed.
  const status = async (url) => (await fetch(url, { redirect: 'manual' })).status;
  const turnOff = async () => {
    await press();
    // The switch is optimistic: the link field leaves the page before the delete commits, so wait for the
    // server action's own answer before anyone fetches the dead link.
    const saved = page.waitForResponse((r) => r.request().method() === 'POST' && 'next-action' in r.request().headers(), { timeout: T });
    saved.catch(() => {});
    await confirm('Turn off the calendar link?', 'Turn off');
    await saved;
    await field().waitFor({ state: 'detached', timeout: T });
  };

  let current = null;
  try {
    await test('calendar: on shows a private link whose feed is a calendar file, without a session', async () => {
      await open();
      // An aborted run may have left the feed on.
      if (await toggle().isChecked()) await turnOff();
      if (await field().count()) throw new Error('a link is shown while the feed is off');
      await page.getByText('Anyone with this link can see', { exact: false }).waitFor({ timeout: 5000 });

      await press();
      await field().waitFor({ timeout: T });
      current = await link();
      if (!(await toggle().isChecked())) throw new Error('switch is off after turning the feed on');
      const webcal = await page.getByRole('link', { name: 'Open in calendar app', exact: true }).getAttribute('href');
      if (webcal !== current.replace(/^https?:/, 'webcal:')) throw new Error('the webcal link does not match the feed link');

      const res = await fetch(current, { redirect: 'manual' });
      if (res.status !== 200) throw new Error(`the feed answered ${res.status}`);
      const type = res.headers.get('content-type') || '';
      if (!type.startsWith('text/calendar')) throw new Error(`Content-Type: ${type}`);
      if (!/no-store/.test(res.headers.get('cache-control') || '')) throw new Error('the feed is cacheable');
      if (!/noindex/.test(res.headers.get('x-robots-tag') || '')) throw new Error('the feed has no noindex header');
      if (res.headers.get('referrer-policy') !== 'no-referrer') throw new Error('the feed has no no-referrer header');
      const body = await res.text();
      if (!body.startsWith('BEGIN:VCALENDAR\r\n')) throw new Error('the feed does not begin with BEGIN:VCALENDAR');
      if (!body.endsWith('END:VCALENDAR\r\n')) throw new Error('the feed does not end with END:VCALENDAR');
      if (body.includes('E2E Tester')) throw new Error("the owner's name is in the feed");
      const long = body.split('\r\n').filter((l) => Buffer.byteLength(l) > 75).length;
      if (long) throw new Error(`${long} line(s) longer than 75 octets`);
      const events = body.split('BEGIN:VEVENT').length - 1;

      await open();
      if ((await link()) !== current) throw new Error('the link changed after a reload');
      return `feed 200 ${type}, ${events} event(s), no-store, noindex; link kept after reload`;
    });

    await test('calendar: Reset link gives a new link and the old one is a 404', async () => {
      if (!current) throw new Error('no feed link from the previous check');
      const old = current;
      await page.getByRole('button', { name: 'Reset link', exact: true }).click();
      await confirm('Reset the calendar link?', 'Reset link');
      await page.waitForFunction(
        ([label, before]) => {
          const input = [...document.querySelectorAll('input')].find((i) => i.labels?.[0]?.textContent === label);
          return input && input.value !== before;
        },
        ['Calendar link', old],
        { timeout: T },
      );
      current = await link();
      const [dead, live] = [await status(old), await status(current)];
      if (dead !== 404) throw new Error(`the old link answered ${dead}`);
      if (live !== 200) throw new Error(`the new link answered ${live}`);
      if (!(await toggle().isChecked())) throw new Error('switch is off after a reset');
      return 'new link 200, old link 404';
    });

    await test('calendar: turning it off makes the link a 404 and stays off after a reload', async () => {
      if (!current) throw new Error('no feed link from the previous check');
      await press();
      const dialog = page.getByRole('alertdialog');
      await dialog.getByText('Turn off the calendar link?', { exact: true }).waitFor({ timeout: 5000 });
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      if ((await status(current)) !== 200) throw new Error('Cancel turned the feed off');
      await turnOff();
      const dead = await status(current);
      if (dead !== 404) throw new Error(`the link answered ${dead} after turning the feed off`);
      await open();
      if (await toggle().isChecked()) throw new Error('the feed is on again after a reload');
      if (await field().count()) throw new Error('a link is shown after a reload');
      current = null;
      return 'Cancel keeps it, Turn off -> 404, off after reload';
    });
  } finally {
    try {
      await open();
      if (await toggle().isChecked()) await turnOff();
    } catch {
      console.warn('calendar: cleanup could not turn the feed off');
    }
  }
}
