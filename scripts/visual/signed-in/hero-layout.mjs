// Hero controls layout on both detail pages, and the Follow button on a person page, at three widths: no
// overlaps, nothing off-screen, no page overflow. Measures the title's text (a DOM Range), not its element:
// the title <p> in Billboard spans half the hero.
const PAGES = [
  ['movie', '/movies/969681', 969681],
  ['series', '/series/51025', 51025],
];
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

// Person hero: the Follow button shares the <h1>'s row. Measured in the wider "Following" state.
const PERSON_PATH = '/people/287';
const PERSON_ID = 287;
const FOLLOW = 'Follow Brad Pitt';
const UNFOLLOW = 'Following Brad Pitt. Unfollow';

// Never throws: setup, every width and the cleanup are each a test() of their own, so a failure here
// cannot skip the detail-page checks below.
async function personHero({ page, base, test }) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const load = async () => {
    let res = await page.goto(base + PERSON_PATH, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + PERSON_PATH, { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`${PERSON_PATH} returned ${res.status()}`);
    await page.getByRole('button', { name: /^(Follow Brad Pitt|Following Brad Pitt\. Unfollow)$/ }).first().waitFor({ timeout: 15000 });
  };
  // Arm the wait for the setFollow POST (next-action; its body carries the id and the new state), then act.
  const withFollow = async (follow, action) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && !!q.headers()['next-action'] && body.includes(`"personId":${PERSON_ID}`) && body.includes(`"follow":${follow}`);
    }, { timeout: 15000 });
    done.catch(() => {});
    await action();
    await done;
  };

  let followed = false;
  try {
  await test('hero-layout: person follows Brad Pitt for the layout checks', async () => {
    await load();
    if (await button(UNFOLLOW).count()) return 'already following';
    followed = true; // before the wait: the request may succeed even if the wait times out
    await withFollow(true, () => button(FOLLOW).click());
    await button(UNFOLLOW).waitFor({ timeout: 10000 });
    return 'followed';
  });

  for (const vp of VIEWPORTS) {
    await test(`hero-layout: person at ${vp.width}`, vp, async () => {
      await load();
      await button(UNFOLLOW).waitFor({ timeout: 10000 });
      const m = await page.evaluate((label) => {
        const box = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
        const h1 = document.querySelector('h1');
        const range = document.createRange();
        range.selectNodeContents(h1);
        const follow = document.querySelector(`button[aria-label="${label}"]`);
        const photo = document.querySelector(`img[alt="${h1.textContent}"]`) || h1.closest('section').firstElementChild;
        return {
          Name: box(range.getBoundingClientRect()),
          Follow: box(follow.getBoundingClientRect()),
          Photo: box(photo.getBoundingClientRect()),
          rowH: h1.parentElement.getBoundingClientRect().height,
          h1H: h1.getBoundingClientRect().height,
          sameRow: follow.parentElement === h1.parentElement,
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
        };
      }, UNFOLLOW);
      const { Name, Follow, Photo, rowH, h1H, sameRow, sw, iw } = m;
      if (!sameRow) throw new Error('the Follow button is not in the <h1> row');
      for (const [n, b] of Object.entries({ Name, Follow, Photo })) {
        if (b.x < 0 || b.x + b.w > iw) throw new Error(`${n} spans x=${Math.round(b.x)}..${Math.round(b.x + b.w)}, viewport ${iw}`);
      }
      const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      if (hit(Name, Follow)) throw new Error('the name overlaps the Follow button');
      if (hit(Photo, Follow)) throw new Error('the photo overlaps the Follow button');
      if (sw > iw) throw new Error(`scrollWidth ${sw} > innerWidth ${iw}`);
      // Inline, the button must fit inside the name's line: the row is exactly as tall as the <h1>.
      const inline = Follow.y < Name.y + Name.h && Follow.y + Follow.h > Name.y;
      if (inline && Math.abs(rowH - h1H) > 0.5) throw new Error(`inline button changes the row height: ${rowH} vs h1 ${h1H}`);
      return `${inline ? 'inline' : 'wrapped under the name'}, button ${Math.round(Follow.w)}x${Math.round(Follow.h)}, scrollWidth ${sw} <= ${iw}`;
    });
  }

  } finally {
    if (followed) {
      // Best effort: a failing cleanup must never hide the steps' real result.
      try {
        await test('hero-layout: person cleanup (unfollow)', async () => {
          await load();
          if (await button(UNFOLLOW).count()) {
            await withFollow(false, () => button(UNFOLLOW).click());
            await button(FOLLOW).waitFor({ timeout: 10000 });
            return 'unfollowed';
          }
          return 'not following';
        });
      } catch (e) {
        console.warn(`hero-layout: person cleanup failed: ${e?.message ?? e}`);
      }
    }
  }
}

export default async function heroLayout({ page, base, test }) {
  await personHero({ page, base, test });

  const anyTrigger = () => page.getByRole('button', { name: /^(Rate this title|Your rating: \d+ out of 10\. Change rating)$/ });
  const dialog = () => page.getByRole('dialog', { name: 'Your rating', exact: true });
  const watchlist = () => page.getByRole('button', { name: /watchlist/i }).first();

  const load = async (path) => {
    let res = await page.goto(base + path, { waitUntil: 'load' });
    if (res.status() === 500) {
      await page.waitForTimeout(3000);
      res = await page.goto(base + path, { waitUntil: 'load' });
    }
    if (res.status() !== 200) throw new Error(`${path} returned ${res.status()}`);
    await watchlist().waitFor({ timeout: 15000 });
    await anyTrigger().first().waitFor({ timeout: 15000 });
    // The custom-lists trigger loads on its own query; measure only once it is in the row.
    await page.getByRole('button', { name: /^(Add to list|In \d+ lists?\. Change lists)$/ }).first().waitFor({ timeout: 15000 });
  };
  // Arm the wait for the setRating POST (next-action, body carries this id and the value) before the click.
  const withWrite = async (id, value, action) => {
    const done = page.waitForResponse((r) => {
      const q = r.request();
      const body = q.postData() ?? '';
      return q.method() === 'POST' && !!q.headers()['next-action'] && body.includes(`"tmdbId":${id}`) && body.includes(`"value":${value}`);
    }, { timeout: 15000 });
    done.catch(() => {});
    await action();
    await done;
  };
  const setTen = async (id) => {
    await anyTrigger().first().click();
    await dialog().waitFor({ timeout: 5000 });
    await withWrite(id, 10, () => dialog().getByRole('button', { name: 'Rate 10 out of 10', exact: true }).click());
    await page.getByRole('button', { name: 'Your rating: 10 out of 10. Change rating', exact: true }).waitFor({ timeout: 10000 });
  };
  const clear = async (id) => {
    await load(pathOf(id));
    if (await page.getByRole('button', { name: 'Rate this title', exact: true }).count()) return;
    await anyTrigger().first().click();
    await dialog().waitFor({ timeout: 5000 });
    await withWrite(id, null, () => dialog().getByRole('button', { name: 'Clear rating', exact: true }).click());
    await page.getByRole('button', { name: 'Rate this title', exact: true }).waitFor({ timeout: 10000 });
  };
  const pathOf = (id) => PAGES.find((p) => p[2] === id)[1];

  const measure = () =>
    page.evaluate(() => {
      const box = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
      const out = {};
      const status = [...document.querySelectorAll('button')].find((b) => /watchlist/i.test(b.getAttribute('aria-label') || b.textContent));
      const row = status.parentElement;
      [...row.querySelectorAll('button')].forEach((b, i) => {
        out[`controls[${i}] ${b.getAttribute('aria-label') || b.textContent.trim()}`] = box(b.getBoundingClientRect());
      });
      const share = document.querySelector('button[aria-label="Share"]');
      out.Share = box(share.getBoundingClientRect());
      const fav = document.querySelector('button[aria-label*="avorites"]');
      out.Heart = box(fav.getBoundingClientRect());
      // Title text: Billboard's title <h1> (its element box covers half the hero, so measure the text).
      const p = document.querySelector('h1.font-bold.drop-shadow-xl');
      const range = document.createRange();
      range.selectNodeContents(p);
      out.Title = box(range.getBoundingClientRect());
      return { boxes: out, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
    });

  const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  // Widest state first: rate both titles 10 once, measure at every width, clear in finally.
  const rated = [];
  try {
    for (const [kind, path, id] of PAGES) {
      await load(path);
      rated.push(id);
      if (await page.getByRole('button', { name: 'Your rating: 10 out of 10. Change rating', exact: true }).count() === 0) await setTen(id);
      for (const vp of VIEWPORTS) {
        await test(`hero-layout: ${kind} at ${vp.width}`, vp, async () => {
          await load(path);
          await page.getByRole('button', { name: 'Your rating: 10 out of 10. Change rating', exact: true }).waitFor({ timeout: 10000 });
          const { boxes, sw, iw } = await measure();
          const names = Object.keys(boxes);
          for (const [n, b] of Object.entries(boxes)) {
            if (b.x < 0 || b.x + b.w > iw) throw new Error(`${n} spans x=${Math.round(b.x)}..${Math.round(b.x + b.w)}, viewport ${iw}`);
          }
          for (let i = 0; i < names.length; i++) {
            for (let j = i + 1; j < names.length; j++) {
              if (intersects(boxes[names[i]], boxes[names[j]])) throw new Error(`"${names[i]}" overlaps "${names[j]}"`);
            }
          }
          if (sw > iw) throw new Error(`scrollWidth ${sw} > innerWidth ${iw}`);
          return `${names.length} boxes clear, scrollWidth ${sw} <= ${iw}`;
        });
      }
    }
  } finally {
    const cleanupErrors = [];
    for (const id of rated) {
      try { await clear(id); } catch (e) { cleanupErrors.push(`hero-layout cleanup ${id}: ${e.message}`); }
    }
    if (cleanupErrors.length) throw new Error(cleanupErrors.join("; "));
  }
}
