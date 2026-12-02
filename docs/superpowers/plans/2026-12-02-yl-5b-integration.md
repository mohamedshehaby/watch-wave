# Your Library 5b + Integration + Program Exit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill the "Because you liked X" home rows, wire ratings into `/watchlist` and `/favorites`, document the program in `CLAUDE.md`, then verify and ship `program/your-library` to `main` and production.

**Architecture:** Two pure functions in `src/lib/becauseYouLiked.ts` carry the logic and its unit tests; `BecauseYouLiked.tsx` is a thin optional-section server component that feeds them from existing actions and renders `MediaGrid`. Integration is prop-threading (`getRatingMap` → cards) plus one tab. Program exit is a gated checklist with three stop-and-ask points.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5.9, Prisma 6 on Neon Postgres, HeroUI v3, Vitest + Testing Library, Playwright harness in `scripts/visual/`, `gh`, `neon` CLI.

**Spec:** `docs/superpowers/specs/2026-12-02-your-library-design.md` (its "Interface contract" is binding). Project rules: `CLAUDE.md`.

**Starting state:** worktree `.worktrees/yl-5b-integration`, branch `feat/yl-5b-integration`, cut from `program/your-library` with sub-projects 1, 2, 3, 4 and 5a merged. Its `.env` points at Neon branch `your-library-dev`. `scripts/visual` has its own gitignored `node_modules`: run `(cd scripts/visual && npm install)` in the worktree before Task 5.

## Global Constraints

- Signed-out rendering is pixel-identical to today on every page except `/profiles`. Every new control and row renders **nothing** when signed out.
- No awaited database read before the first byte of a detail, season, episode or person page; no `loading.tsx` on a route that can `notFound()`.
- Nothing user-specific goes through a shared cache. `/`, `/favorites` and `/watchlist` stay `force-dynamic`.
- A TMDB or database failure in a home row must not blank the home page: catch, `console.warn`, render nothing.
- `paths.*()` for every href, `parseId`/`parsePage` for params, `buildMetadata` for metadata, raw `<h1>` for page titles.
- HeroUI v3 API is never written from memory: any step touching a HeroUI component starts with the `heroui-react` skill and the heroui-react MCP docs for that component.
- No schema change in this plan. Production is migrated by hand with `npx prisma migrate deploy` **before** `main` is pushed.
- Secrets and test credentials never appear in chat, commits or logs. Never `cat` or `echo` `.env`, `.env.e2e` or a connection string; pass them by command substitution only.
- Contract names are used exactly: `getRatings`, `getRatingMap`, `getWatchedKeys`, `getWatchStatusPage`, `getFavorites`, `currentUserId`, `RatedGrid`, `WatchlistTab`, `paths.watchlist(tab?, page?)`. Keys are `"mediaType:tmdbId"`.
- Version ceilings: ESLint 9, TypeScript 5.x. No new dependencies.
- Feature branch commits only; nothing is committed directly on `main`.
- Every server this plan starts (worktree and, in Task 7, the main checkout) runs on port **3106** in every command (other worktrees run servers at the same time), never 3100. `npm run visual:behavior -- <url>` hands the URL only to `spa-nav.mjs` (see `scripts/visual/README.md`), so the behavior checks are run as `node scripts/visual/behavior.mjs <url> && node scripts/visual/spa-nav.mjs <url>`.

## Review Focus

1. **A favorite the user rated low becomes a seed.** A title favorited long ago and since rated 3 must not produce "Because you liked …". Pinned by `pickSeeds` test "skips a favorite rated below 8" (Task 1).
2. **The same title appears in both rows.** Two similar seeds share recommendations; the second row must not repeat cards the first row shows. Pinned by `buildRows` test "does not repeat a title across rows" (Task 1).
3. **One seed's TMDB call fails.** The other row must still render. Pinned by component test "renders the surviving row when one seed rejects" (Task 2).
4. **A seed is itself recommended for the other seed.** A row must never recommend a title named in a row heading. Pinned by `buildRows` test "never recommends a seed" (Task 1).
5. **Rated tab reached with `&page=3`.** `RatedGrid` has no pagination; `/watchlist?tab=rated&page=3` must render the full rated list, not an empty page or a 404. Pinned by the Task 3 view test "ignores page on the rated tab".

---

### Task 1: Pure seed picker and row filter

**Files:**
- Create: `src/lib/becauseYouLiked.ts`
- Test: `src/lib/becauseYouLiked.test.ts`

**Interfaces:**
- Consumes: `MediaSummary`, `MediaType` from `@/lib/types`.
- Produces:

```ts
export const SEED_MIN_RATING = 8;
export const MAX_SEEDS = 2;
export const ROW_SIZE = 4;
export type Seed = { mediaType: MediaType; tmdbId: number; title: string };
type RatedLike = Seed & { value: number };          // structural subset of Prisma Rating
export function pickSeeds(ratings: RatedLike[], favorites: Seed[]): Seed[];
export function buildRows(
  candidates: { seed: Seed; items: MediaSummary[] }[],
  excludeKeys: Iterable<string>,
): { seed: Seed; items: MediaSummary[] }[];
```

Rules the tests pin: both inputs to `pickSeeds` arrive newest first and that order is kept. Ratings with `value >= 8` are taken first; if that yields fewer than two, favorites **top up** (they do not replace) in order, skipping any favorite already chosen or rated below 8. `buildRows` walks candidates in order; for each it drops items whose `"mediaType:id"` is in `excludeKeys`, is any candidate's seed, or was shown by an earlier row; a row with fewer than `ROW_SIZE` survivors is dropped; a kept row is sliced to exactly `ROW_SIZE`.

- [ ] **Step 1: Write the failing tests**

Test helpers: `r(tmdbId, value, mediaType = "movie")` → `{ mediaType, tmdbId, title: "T" + tmdbId, value }`; `f(...)` → the same without `value`; `m(id, mediaType = "movie")` → a full `MediaSummary` (shape: `src/features/media/MediaGrid.test.tsx:13-16`); `ids(row)` → `row.items.map(i => i.id)`.

```ts
describe("pickSeeds", () => {
  it("takes the two most recent ratings of 8 or more", () =>
    expect(pickSeeds([r(1, 9), r(2, 7), r(3, 8), r(4, 10)], [f(9)]).map(s => s.tmdbId)).toEqual([1, 3]));
  it("treats exactly 8 as liked and 7 as not", () =>
    expect(pickSeeds([r(1, 7), r(2, 8)], []).map(s => s.tmdbId)).toEqual([2]));
  it("tops up from favorites when fewer than two ratings qualify", () =>
    expect(pickSeeds([r(1, 9)], [f(5), f(6)]).map(s => s.tmdbId)).toEqual([1, 5]));
  it("uses favorites alone when nothing is rated", () =>
    expect(pickSeeds([], [f(5), f(6), f(7)]).map(s => s.tmdbId)).toEqual([5, 6]));
  it("never returns the same title twice", () =>
    expect(pickSeeds([r(1, 9)], [f(1), f(2)]).map(s => s.tmdbId)).toEqual([1, 2]));
  it("keeps a movie and a series that share a tmdbId", () =>
    expect(pickSeeds([r(1, 9, "movie")], [f(1, "tv")])).toHaveLength(2));
  it("skips a favorite rated below 8", () =>
    expect(pickSeeds([r(5, 3)], [f(5), f(6)]).map(s => s.tmdbId)).toEqual([6]));
  it("returns nothing for an empty library", () => expect(pickSeeds([], [])).toEqual([]));
  it("returns only title, mediaType and tmdbId", () =>
    expect(pickSeeds([r(1, 9)], [])).toEqual([{ mediaType: "movie", tmdbId: 1, title: "T1" }]));
});

describe("buildRows", () => {
  const A = f(100), B = f(200);
  it("drops rated or watched titles and keeps the first four survivors", () =>
    expect(ids(buildRows([{ seed: A, items: [1, 2, 3, 4, 5, 6].map(i => m(i)) }], ["movie:2", "movie:3"])[0]))
      .toEqual([1, 4, 5, 6]));
  it("hides a row when fewer than 4 remain", () =>
    expect(buildRows([{ seed: A, items: [1, 2, 3, 4].map(i => m(i)) }], ["movie:4"])).toEqual([]));
  it("matches the exclusion key on media type", () =>
    expect(buildRows([{ seed: A, items: [1, 2, 3, 4].map(i => m(i)) }], ["tv:1"])).toHaveLength(1));
  it("does not repeat a title across rows", () => {
    const rows = buildRows([
      { seed: A, items: [1, 2, 3, 4].map(i => m(i)) },
      { seed: B, items: [1, 2, 5, 6, 7, 8].map(i => m(i)) },
    ], []);
    expect(ids(rows[1])).toEqual([5, 6, 7, 8]);
  });
  it("never recommends a seed", () =>
    expect(ids(buildRows([
      { seed: A, items: [200, 1, 2, 3, 4].map(i => m(i)) },
      { seed: B, items: [] },
    ], [])[0])).toEqual([1, 2, 3, 4]));
  it("keeps the second row when the first is hidden", () =>
    expect(buildRows([
      { seed: A, items: [] },
      { seed: B, items: [1, 2, 3, 4].map(i => m(i)) },
    ], []).map(row => row.seed)).toEqual([B]));
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- --run src/lib/becauseYouLiked.test.ts`
Expected: FAIL, cannot resolve `@/lib/becauseYouLiked`.

- [ ] **Step 3: Implement `pickSeeds` and `buildRows` in `src/lib/becauseYouLiked.ts`** with the signatures above. One `Set<string>` of keys per function; no other state.

- [ ] **Step 4: Run to verify pass**

Run: `npm test -- --run src/lib/becauseYouLiked.test.ts` → 15 passed. Then `npx tsc --noEmit` → no output.

- [ ] **Step 5: Commit**

```bash
git add src/lib/becauseYouLiked.ts src/lib/becauseYouLiked.test.ts
git commit -m "feat(home): pure seed picker and row filter for Because you liked"
```

---

### Task 2: Fill `BecauseYouLiked.tsx`

**Files:**
- Modify: `src/features/media/BecauseYouLiked.tsx` (placeholder returning `null`)
- Test: `src/features/media/BecauseYouLiked.test.tsx`

**Interfaces:**
- Consumes: `pickSeeds`, `buildRows`, `Seed` (Task 1); `currentUserId()` from `@/lib/auth/currentUserId`; `getRatings()` from `@/lib/actions/ratings`; `getFavorites()` from `@/lib/actions/favorites`; `getWatchedKeys()` from `@/lib/actions/watchStatus`; `getMovieRecommendations(id)` / `getTvRecommendations(id)` from `@/lib/tmdb/recommendations`; `MediaGrid`.
- Produces: `export default async function BecauseYouLiked(): Promise<React.ReactElement | null>` — no props. `src/app/page.tsx` already mounts it; do not edit that file here.

Behaviour, in order:
1. `await currentUserId()`; `null` → return `null` before any other call.
2. `Promise.all([getRatings(), getFavorites(), getWatchedKeys()])`. The rated keys come from the `getRatings()` result; do not also call `getRatingMap()`.
3. `pickSeeds(ratings, favorites)`; empty → `null`.
4. `Promise.allSettled` over the seeds, first page only. A rejected seed is `console.warn("recommendations unavailable for", seed.title, reason)` and contributes `items: []`.
5. `buildRows(candidates, [...ratedKeys, ...watchedKeys])`; empty → `null`.
6. Render a fragment of `<MediaGrid key title={`Because you liked ${seed.title}`} fetchItems={() => Promise.resolve({ items, page: 1, totalPages: 1, totalResults: items.length })} />`, no `href`. A fragment, not a wrapper `div`, so the home `Container`'s `gap-12` spaces the rows.
7. The whole body sits in one `try/catch`: `console.warn("because-you-liked rows unavailable for the home page", e)`, return `null` (pattern: `src/features/media/TrendingRow.tsx:14-19`).

No HeroUI component is needed here; if one is added, check it with the `heroui-react` skill / MCP docs first.

- [ ] **Step 1: Write the failing tests**

`vi.mock` the five modules above plus `next/image` and `next/navigation` as `MediaGrid.test.tsx:6-11` does. Render with `render(<>{await BecauseYouLiked()}</>)`. `recs(from)` returns a `Paginated` of six items with ids `from … from+5` titled `Movie <id>`.

```ts
it("renders nothing and reads nothing when signed out", async () => {
  mockCurrentUserId.mockResolvedValue(null);
  expect(await BecauseYouLiked()).toBeNull();
  expect(mockGetRatings).not.toHaveBeenCalled();
  expect(mockMovieRecs).not.toHaveBeenCalled();
});
it("renders one row per seed with four cards each", async () => {
  // ratings: movie 603 "The Matrix" 9, tv 1399 "Game of Thrones" 8
  expect(screen.getByRole("heading", { name: "Because you liked The Matrix" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Because you liked Game of Thrones" })).toBeInTheDocument();
  expect(screen.getAllByRole("link")).toHaveLength(8);
  expect(mockMovieRecs).toHaveBeenCalledWith(603);
  expect(mockTvRecs).toHaveBeenCalledWith(1399);
  expect(screen.queryByText("See All")).not.toBeInTheDocument();
});
it("leaves out titles the user has rated or watched", async () => {
  // ratings additionally hold movie 10 (value 5); getWatchedKeys → ["movie:11"]; recs(10)
  expect(screen.queryByRole("link", { name: "Movie 10" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Movie 11" })).not.toBeInTheDocument();
});
it("renders the surviving row when one seed rejects", async () => {
  mockMovieRecs.mockRejectedValue(new Error("tmdb down"));
  expect(screen.getAllByRole("heading")).toHaveLength(1);
  expect(warn).toHaveBeenCalled();
});
it("renders nothing when the database read throws", async () => {
  mockGetRatings.mockRejectedValue(new Error("db down"));
  expect(await BecauseYouLiked()).toBeNull();
  expect(warn).toHaveBeenCalled();
});
it("renders nothing for a signed-in user with an empty library", async () => {
  expect(await BecauseYouLiked()).toBeNull();
  expect(mockMovieRecs).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run to verify failure** — `npm test -- --run src/features/media/BecauseYouLiked.test.tsx` → the heading tests FAIL (placeholder returns `null`).
- [ ] **Step 3: Implement** per the seven points above.
- [ ] **Step 4: Verify** — same command → 6 passed; `npm run lint` and `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit**

```bash
git add src/features/media/BecauseYouLiked.tsx src/features/media/BecauseYouLiked.test.tsx
git commit -m "feat(home): Because you liked rows from ratings and favorites"
```

---

### Task 3: "Rated" tab and rating badges

**Files:**
- Modify: `src/features/media/MediaCard.tsx`, `src/features/media/MediaCard.test.tsx`
- Modify: `src/features/favorites/FavoritesView.tsx`, `src/features/favorites/FavoritesGrid.tsx`
- Modify (sub-project 2's files, all in `src/features/library/`): `watchlistTabs.ts`, `WatchlistView.tsx`, `WatchStatusGrid.tsx`, and their existing tests `watchlistTabs.test.ts`, `WatchlistTabs.test.tsx`, `WatchlistView.test.tsx`, `WatchStatusGrid.test.tsx`. `WatchlistTabs.tsx` and `src/app/watchlist/page.tsx` need no edit: the tabs are generated from `WATCHLIST_TABS` and the page already parses `tab` with `parseWatchlistTab`. Create no files.

**Interfaces:**
- Consumes: `getRatingMap(): Promise<Record<string, number>>`; `RatedGrid` (server, no props); `src/features/ratings/RatingBadge.tsx` (sub-project 3) — default export, props `{ value: number | null }`, renders nothing for `null`; `MediaCard` imports it as `UserRatingBadge` (it is distinct from the TMDB-score `src/features/common/RatingBadge.tsx`). From sub-project 2: `WATCHLIST_TABS`, `parseWatchlistTab` (`watchlistTabs.ts`), `WatchlistTabs({ tab, counts })` with `counts: Partial<Record<WatchlistTab, number>>`, `WatchlistView({ tab, page })`, `WatchStatusGrid({ items })`. `WatchlistTab = "watchlist" | "watched" | "rated"`; `paths.watchlist("rated")` → `/watchlist?tab=rated`.
- Produces: `MediaCard` prop `userRating?: number`; `FavoritesGrid` prop `ratingMap?: Record<string, number>`; the same prop on `WatchStatusGrid`.

Decisions:
- Badge slot in `MediaCard`: `<div className="pointer-events-none absolute left-2 top-2 z-20">` holding `<UserRatingBadge value={userRating} />` (the same overlay classes `RatedGrid` uses), rendered only when `userRating !== undefined`. Top-left, because the favorites heart owns top-right. With the prop absent the DOM is unchanged, which keeps every signed-out baseline identical.
- `FavoritesGrid` and `WatchStatusGrid` both render `MediaCard`, so each only passes `userRating`. `RatedGrid` already overlays its own badge and is not changed.
- Views call `getRatingMap()` in the same `Promise.all` as their existing list read, and pass `ratingMap[`${mediaType}:${tmdbId}`]`.
- Tab order `Watchlist`, `Watched`, `Rated`: append `{ id: "rated", label: "Rated", emptyText: "You haven't rated anything yet." }` to `WATCHLIST_TABS` — that one entry enables `parseWatchlistTab("rated")` and the third tab. The Rated count is `Object.keys(ratingMap).length` (no extra query), passed as `counts={{ ...counts, rated }}`. In `WatchlistView` the `rated` branch renders `<RatedGrid />` with no `Pagination`, never calls `getWatchStatusPage` and ignores `page` (no past-the-end redirect). Unknown `tab` still falls back to `watchlist`.
- `WatchlistTabs.tsx` (HeroUI `Tabs`) is not edited. If it turns out to need a change, load the `heroui-react` skill and read the `Tabs` MCP docs first.

- [ ] **Step 1: Failing tests**

`MediaCard.test.tsx` (stub the badge module so the test does not depend on its markup: `vi.mock("@/features/ratings/RatingBadge", () => ({ default: ({ value }: { value: number | null }) => <span data-testid="rating-badge">{value}</span> }))`):

```ts
it("shows the user's rating badge when userRating is given", () => {
  renderWithQuery(<MediaCard media={base} userRating={8} />);
  expect(screen.getByTestId("rating-badge")).toHaveTextContent("8");
});
it("renders no badge slot without userRating", () => {
  renderWithQuery(<MediaCard media={base} />);
  expect(screen.queryByTestId("rating-badge")).not.toBeInTheDocument();
});
```

In sub-project 2's test files, in their existing style:

```ts
// watchlistTabs.test.ts — update "lists Watchlist then Watched" to expect ["watchlist", "watched", "rated"]
it("parses the rated tab")                                     // parseWatchlistTab("rated") === "rated"
it("still falls back to watchlist for an unknown tab")         // sub-project 2's fallback test with "rated" removed from its list; "bogus" → "watchlist"
// WatchlistTabs.test.tsx — update the existing toHaveLength(2) to 3
it("offers a Rated tab that pushes /watchlist?tab=rated")      // counts { watchlist: 12, watched: 48, rated: 7 } → third tab "Rated 7"; click → push(paths.watchlist("rated"))
// WatchlistView.test.tsx — additionally mock @/lib/actions/ratings (getRatingMap) and stub @/features/ratings/RatedGrid
it("renders RatedGrid and no status grid on tab=rated")        // RatedGrid stub present; getWatchStatusPage not called; tabs counts contain '"rated":1' for a one-entry map
it("ignores page on the rated tab")                            // WatchlistView({ tab: "rated", page: 3 }) → RatedGrid stub present, no Pagination, no redirect
// WatchStatusGrid.test.tsx
it("passes each card its rating from ratingMap")               // ratingMap {"movie:969681": 7} → that card shows "Your rating: 7 out of 10", the tv card shows none
```

- [ ] **Step 2: Run** `npm test -- --run src/features/media/MediaCard.test.tsx src/features/library` → new tests FAIL.
- [ ] **Step 3: Implement** per the decisions above.
- [ ] **Step 4: Verify** — `npm test -- --run` all green; `npm run lint`; `npx tsc --noEmit`.
- [ ] **Step 5: Commit**

```bash
git add src/features src/app/watchlist
git commit -m "feat(library): Rated tab on /watchlist and rating badges on library cards"
```

---

### Task 4: robots and sitemap

**Files:**
- Modify: `src/app/robots.ts:11`, `src/app/robots.test.ts`, `src/app/sitemap.test.ts`

- [ ] **Step 1: Failing test** in `robots.test.ts` (also add `"/watchlist"` to the existing `toEqual` array in "allows everything except the private and API routes", `robots.test.ts:11-15`, or it fails after Step 3):

```ts
it("disallows /watchlist alongside /favorites", () => {
  expect(robots().rules).toMatchObject({ disallow: ["/api/", "/auth", "/profiles", "/favorites", "/watchlist"] });
});
```

And a guard in `sitemap.test.ts` (passes today, must keep passing):

```ts
it("never lists a personalised route", async () => {
  const urls = (await sitemap()).map(e => e.url);
  expect(urls.filter(u => /\/(watchlist|favorites|profiles|auth)(\?|$)/.test(u))).toEqual([]);
});
```

- [ ] **Step 2: Run** `npm test -- --run src/app/robots.test.ts src/app/sitemap.test.ts` → robots FAIL, sitemap PASS.
- [ ] **Step 3: Implement** — append `"/watchlist"` to the `disallow` array and name it in the comment above. `sitemap.ts` is not edited.
- [ ] **Step 4: Run** the same command → all PASS.
- [ ] **Step 5: Commit** `git commit -am "chore(seo): disallow /watchlist for crawlers"`.

---

### Task 5: Signed-in checks and layout at 390 / 768 / 1440

**Files:**
- Create: `scripts/visual/signed-in/home.mjs`, `scripts/visual/signed-in/hero-layout.mjs`
- Modify: `scripts/visual/behavior.mjs` (one new signed-out check, number 39 — sub-project 1 added 38), `scripts/visual/README.md`
- Modify only if a check fails: `src/features/library/HeroLibraryControls.tsx`, the two detail views' hero markup, `src/app/page.tsx`

**Interfaces:**
- Consumes: the runner contract — each file `export default async function ({ page, base, test })`. `test(name, fn)` or `test(name, viewport, fn)`, where `fn` receives the shared signed-in `page`, throws to fail and may return a detail string; the viewport is 1440×900 unless one is given. Run with `npm run visual:signed-in -- http://localhost:3106`.
- Produces: nothing consumed by later tasks.

`home.mjs` seeds its own data, so it does not depend on another feature's UI:
- Read the signed-in email from `GET ${base}/api/auth/session` through `page.request`; never log it.
- Call `process.loadEnvFile(".env")` (the runner is not started with `--env-file`) and throw unless `process.env.NEON_BRANCH === "your-library-dev"` — the marker sub-project 1 wrote to `.env` and `seed-e2e-user.mjs` requires. Then open `new PrismaClient()`. Look the user up by email; **throw if absent** — the e2e user exists only on `your-library-dev`, so this is also the guard against running on production.
- In `try`: `deleteMany` this user's ratings, then create `{ mediaType: "movie", tmdbId: 603, title: "The Matrix", value: 9 }` and `{ mediaType: "tv", tmdbId: 1399, title: "Game of Thrones", value: 9 }`. In `finally`: `deleteMany` the ratings again and `$disconnect()`.

Checks in `home.mjs`:
1. `home: two "Because you liked" rows with four cards each` (1440×900) — `h2` texts include both `Because you liked The Matrix` and `Because you liked Game of Thrones`; each row's grid has exactly 4 `h4.truncate`.
2. `home: row order` — in DOM order of all `h2`: any `/continue watching/i` heading comes before every `/^Because you liked/`, and those come before `Trending This Week`.
3. `home: a rated title leaves its row` — take the first card `href` of row 1, parse its id, create a `Rating` (value 5) for it, reload, assert no `a[href="<that href>"]` under any `Because you liked` row.
4. `home: no horizontal overflow` at 390, 768 and 1440 — `document.documentElement.scrollWidth <= window.innerWidth`.

Checks in `hero-layout.mjs`, for `/movies/969681` and `/series/51025` at 390×844, 768×1024 and 1440×900 (six checks): wait for `getByRole("button", { name: /watchlist/i })`; collect `boundingBox()` of every button in the hero controls row, the `Share` button, the favorites heart and the page `h1`; assert no two boxes intersect, every box lies within `[0, viewport.width]`, and `scrollWidth <= innerWidth`.

New `behavior.mjs` check (signed out, 1440): `39. signed-out home has no personalised rows` — no `h2` matches `/Because you liked|Continue watching/i`.

- [ ] **Step 1: Write the three scripts.**
- [ ] **Step 2: Run them**

```bash
npm run build && (PORT=3106 npm run start &) && sleep 5
npm run visual:signed-in -- http://localhost:3106
node scripts/visual/behavior.mjs http://localhost:3106 && node scripts/visual/spa-nav.mjs http://localhost:3106
```

Expected: every line `PASS`. A FAIL in `hero-layout` or check 4 is a layout bug, not a test bug.

- [ ] **Step 3: Fix any overlap.** Use the `heroui-react` skill / MCP docs before changing any HeroUI prop. Allowed fixes, smallest first: smaller gap or icon-only buttons below `md` in `HeroLibraryControls`; moving the controls row to its own line under the share/heart pair below `md`. The share and favorite buttons keep their current classes (`absolute right-[4.25rem] top-4 … md:right-[5.25rem] md:top-8`, `MovieDetailsView.tsx:131`) — moving them changes signed-out pixels. Re-run Step 2 until green.
- [ ] **Step 4: Prove signed-out pixels did not move**

```bash
npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3106
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
cat scripts/visual/out/report/report.md; kill $(lsof -ti:3106)
```

Expected: PASS for `movies-969681-*`, `movies-634649-*`, `series-51025-*`, `home-*`, `favorites-signed-out-*`. Any other FAIL: open the `*.diff.png`; only card-content drift on live-ranking pages is acceptable (README "Live data drift").

- [ ] **Step 5:** Add a "Signed-in checks" paragraph to `scripts/visual/README.md` naming both files and that `home.mjs` writes and removes its own `Rating` rows.
- [ ] **Step 6: Commit** `git add scripts/visual src && git commit -m "test(visual): signed-in home and hero layout checks"`.

---

### Task 6: `CLAUDE.md`

**Files:** Modify `CLAUDE.md` only.

Read the merged code first and document what exists, not what the spec predicted. Required content:

- [ ] **Step 1: Commands** — `npm run visual:signed-in -- [baseUrl]` (keep sub-project 1's entry; add it if missing).
- [ ] **Step 2: Layout** — routes: add `/watchlist?tab=watchlist|watched|rated&page=`; describe `/profiles` as the account page that redirects to `/auth` signed out. Feature modules: add `library`, `ratings`. `src/lib`: add `auth/currentUserId.ts`, `types/library.ts`, `becauseYouLiked.ts`.
- [ ] **Step 3: Data flow**, one bullet each:
  - Action files `watchStatus.ts`, `ratings.ts`, `episodes.ts`, `recentViews.ts`, `account.ts`: exported names, zod on mutations, `{ error: "unauthenticated" }` / empty reads, never throwing for a missing session.
  - **Hero arrangement:** `HeroLibraryControls` is a final, absolutely-positioned client row left of the share button in both detail views; it renders `StatusControls` then `RatingControl`; each reads its own state with a hydration- and session-gated `useQuery`; share and favorite buttons were not moved.
  - **Home order:** `ContinueWatching`, `BecauseYouLiked`, `TrendingRow`, `RecentlyViewed`, then the list rows; the first two sit in `Suspense` with a `null` fallback and are optional sections.
  - `BecauseYouLiked`: seeds and filter live in `src/lib/becauseYouLiked.ts` (≥ 8, top-up from favorites, max 2, 4-card rows, hidden under 4).
  - `/watchlist`: `force-dynamic`, redirect to `/auth`, unknown `tab` → `watchlist`, Rated tab is `RatedGrid` without pagination, badges via `getRatingMap` on `/favorites` and `/watchlist`.
  - Episode tracking and continue-watching rules; synced recently viewed (signed-in views never touch local storage).
  - **The rule, in bold:** every control and row added by this program renders nothing when signed out; signed-out baselines are the regression gate.
- [ ] **Step 4: Database** — the four tables with their unique keys, enum `WatchState`, the `Rating.value` `CHECK`, cascade from `User`; Neon branch `your-library-dev` is the development and e2e database.
- [ ] **Step 5: Harness** — `signed-in.mjs` runner, `seed-e2e-user.mjs`, gitignored `.env.e2e`, one file per feature in `scripts/visual/signed-in/`. Add `.github/workflows/ci.yml` and its steps under Commands. Remove the `createAccount.ts` quirk if sub-project 1 left it; replace the `loading.tsx` sentence with "Only `/search`, `/favorites` and `/watchlist` have one" if `/watchlist` has one.
- [ ] **Step 6: Verify** — `grep -c "watchlist" CLAUDE.md` ≥ 5; every path named in the new text exists (`ls` each). Commit `git commit -am "docs: document the Your Library program in CLAUDE.md"`.

---

### Task 7: Merge and program-exit verification

Run from the main checkout on `program/your-library`. Nothing in this task changes production.

- [ ] **Step 1: Merge** — `git checkout program/your-library && git merge --no-ff feat/yl-5b-integration`. Expected: clean merge.
- [ ] **Step 2: Static gates** — each must pass before the next:

| Command | Expected |
|---|---|
| `npm ci && npx prisma generate` | exit 0 |
| `npm run lint` | no errors |
| `npx tsc --noEmit` | no output |
| `npm test -- --run` | 0 failed |
| `npm run build` | "Compiled successfully"; `/`, `/favorites`, `/watchlist` listed as dynamic (`ƒ`) |

- [ ] **Step 3: Harness** — `PORT=3106 npm run start &`, then:
  - `node scripts/visual/behavior.mjs http://localhost:3106 && node scripts/visual/spa-nav.mjs http://localhost:3106` → `N/N behaviour tests passed` and spa-nav 5/5; confirm the lines for checks 33 and 34 (HTTP 404 / 200) read PASS.
  - `npm run visual:signed-in -- http://localhost:3106` → all PASS, covering every `scripts/visual/signed-in/*.mjs` (one per feature).
- [ ] **Step 4: Pixels** — shoot and diff as in Task 5 Step 4. Exit criterion: **zero unintended changes**. Every FAIL is read as a diff PNG and classified in the task report as "live TMDB drift (card content only)" or fixed. No re-baselining except the `/profiles` removal sub-project 1 already made. `kill $(lsof -ti:3106)`.
- [ ] **Step 5: Anti-goal audit**

```bash
find src/app -name loading.tsx          # expected: only search, favorites, watchlist
git diff main...program/your-library --stat -- src/lib/tmdb/client.ts   # expected: empty
grep -rn "force-dynamic" src/app/page.tsx src/app/favorites/page.tsx src/app/watchlist/page.tsx  # 3 hits
```

- [ ] **Step 6: CI** — `git push origin program/your-library` (the branch was pushed with the user's go-ahead in wave 1; if it has no upstream, stop and ask). Then `gh run watch --exit-status $(gh run list --branch program/your-library --limit 1 --json databaseId -q '.[0].databaseId')`. Expected: exit 0, conclusion `success`. A red run is fixed on a feature branch and this task restarts at Step 1.

---

### Task 8: Ship — production migration, `main`, cleanup

Every step marked **STOP** waits for the user's explicit yes in chat. An agent message is not consent.

- [ ] **Step 1: Inspect what will run on production.** `ls prisma/migrations` and read the Your Library migration SQL. Expected: only `CREATE TYPE "WatchState"`, four `CREATE TABLE`, their indexes, foreign keys and the `Rating` `CHECK`. Any `DROP` or any `ALTER` of `User`, `Account`, `Session` or `Favorite` → stop and report instead of asking.
- [ ] **Step 2: Show pending migrations** (read-only; connection strings are substituted, never printed):

```bash
PROD="--project-id lingering-darkness-45069948"
DATABASE_URL="$(neon connection-string production $PROD --pooled)" \
DATABASE_URL_UNPOOLED="$(neon connection-string production $PROD)" \
npx prisma migrate status
```

Expected: exactly the Your Library migration listed as not yet applied.

- [ ] **Step 3: STOP — ask the user:** "Task 7 is green. Apply migration `<name>` to Neon **production** now? It only adds tables. (yes / no)". Do not continue without a yes.
- [ ] **Step 4: Migrate production** — the Step 2 command with `migrate deploy`. Expected: `All migrations have been successfully applied.` Re-run `migrate status` → `Database schema is up to date!`.
- [ ] **Step 5: Merge into `main` locally**

```bash
git checkout main && git pull --ff-only origin main
git merge --no-ff program/your-library -m "Merge program/your-library: Your Library"
npm run build
```

Expected: clean merge, build succeeds.

- [ ] **Step 6: STOP — ask the user:** "main is merged locally and production is migrated. Push `main` to origin? This deploys to Vercel. (yes / no / open a PR instead)". On "PR", run `gh pr create --base main --head program/your-library` and stop.
- [ ] **Step 7: Push and smoke-test** — `git push origin main`; `gh run watch --exit-status` on the `main` run. When Vercel reports the deployment ready: `curl -s -o /dev/null -w "%{http_code}" https://<production-host>/watchlist` → `307`; `/` → `200`; `/movies/0` → `404`.
- [ ] **Step 8: Remove worktrees and feature branches**

```bash
for n in yl-1-foundation yl-2-watchlist yl-3-ratings yl-4-episodes yl-5a-recent-sync yl-5b-integration; do
  git worktree remove ".worktrees/$n" && git branch -d "feat/$n"
done
git worktree prune && git worktree list && git branch --list 'feat/yl-*'
```

Expected: only the main checkout listed; no `feat/yl-*` left. `-d` (never `-D`) and no `--force`: a refusal means unmerged or uncommitted work, which is reported, not forced. `program/your-library` is kept. Remote `feat/yl-*` branches, if any exist, are listed for the user and not deleted.

- [ ] **Step 9: STOP — ask the user about the Neon branch.** "Delete Neon branch `your-library-dev`? It holds the seeded e2e user, so `npm run visual:signed-in` will need a new child branch and a reseed afterwards. (delete / keep)". On "delete": first re-point the main checkout with `neon link --project-id lingering-darkness-45069948 --branch production -y` and remove the marker with `sed -i '' '/^NEON_BRANCH=/d' .env` (it must not survive on a `.env` that points at production: `seed-e2e-user.mjs` trusts it), then `neon branches delete your-library-dev --project-id lingering-darkness-45069948`. On "keep": leave `.env` untouched and say so in the final report.
