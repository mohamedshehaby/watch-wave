# Quality and Polish Implementation Plan (sub-project D)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make watch-wave's existing pages correct and shareable — real `<a>` links on every media card, a real HTTP 404 when `notFound()` fires, shared and tested page-param parsing, `generateMetadata` on every page, `sitemap.xml` / `robots.txt`, a localStorage-backed "Recently Viewed" row, and a Share button.

**Architecture:** Four independent slices, all in new files except a handful of small additive edits. (1) `src/lib/params.ts` centralises `parsePage`/`parseId`, replacing the copies in the two genre pages and the raw `parseInt` in the list/search pages. (2) The 404 fix removes every `loading.tsx` that sits above code able to call `notFound()` — Next flushes the HTTP status as soon as the first Suspense boundary emits its fallback, so any `loading.tsx` on such a route pins the response at 200; skeletons survive as in-view `<Suspense>` fallbacks wherever the required data has already resolved. (3) `src/lib/metadata.ts` exposes `buildMetadata()` and `siteUrl()`, consumed by a `generateMetadata` export on all nine existing pages plus `app/sitemap.ts` and `app/robots.ts`. (4) `src/lib/recent.ts` holds pure, unit-tested localStorage helpers behind `src/lib/types/recent.ts`; `RecordRecentlyViewed` (renders null) writes on mount in both detail views and `RecentlyViewed` reads them into a `MediaGrid`-styled row on the home page, rendering nothing until hydrated and nothing when empty. `ShareButton` uses `navigator.share` with a `navigator.clipboard` + HeroUI `toast` fallback.

**Tech Stack:** Next 16 App Router, React 19, TypeScript 5.9 (strict), Tailwind 4, HeroUI v3 (`Toast`, `toast`), Vitest + React Testing Library, Playwright harness in `scripts/visual/`.

**Spec:** `docs/superpowers/specs/2026-09-12-discovery-and-polish-design.md` — §2 row D, §3.3 (`sitemap.xml` / `robots.txt`), §3.4 (hero `ShareButton`, `RecordRecentlyViewed` as first child of each detail view), §3.5 "D: Quality and polish", §4 (error contract), §5 (404-status and card-link behavior checks), §6 (docs).

---

## Global Constraints

- Branch off `program/discovery-polish` (`2214730`): `git checkout -b feat/quality program/discovery-polish`. Never commit to `main` or to `program/discovery-polish`. Never run `git reset`, `git rebase`, `git commit --amend`, or any other history rewrite on this branch.
- This branch is developed **in parallel**, in its own worktree, alongside `feat/discovery` (A), `feat/search-people` (B) and `feat/detail-depth` (C), all branched from the same commit. **D merges first** (order D → A → B → C). Put every new piece of logic in a brand-new file; touch shared files only through the small, clearly delimited, additive edits scoped below and repeated in "Merge notes".
- Files this sub-project **owns exclusively** (per the shared brief): `src/app/loading.tsx` and every per-route `loading.tsx`, every `generateMetadata` export, `src/app/sitemap.ts`, `src/app/robots.ts`, `src/lib/params.ts`, `src/lib/metadata.ts`, `src/lib/recent.ts`, `src/lib/types/recent.ts`, `src/features/media/MediaCard.tsx`, `src/features/media/RecentlyViewed.tsx`, `src/features/media/RecordRecentlyViewed.tsx`, `src/features/common/ShareButton.tsx`, `src/hooks/useIsHydrated.ts`.
- Sub-projects A, B and C keep their own local `parsePage` copies in their new pages with a note "D replaces this with `@/lib/params`"; the merge agent switches them after D merges. **Do not** reach into their files.
- Env var names stay exactly `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY`. The new `NEXT_PUBLIC_SITE_URL` is optional and falls back to `http://localhost:3000`; it is read at request time in `sitemap.ts`/`robots.ts`, so it is **not** added to `next.config.js`'s `env` block.
- Every internal href comes from `src/app/paths.ts`. This plan adds **no** new `paths.*` builder — `sitemap.ts` composes absolute URLs from the existing builders.
- Nothing outside `src/lib/tmdb` imports `src/lib/tmdb/types.raw.ts`. Domain types come from the barrel `@/lib/types`. Client components import only `@/lib/types` and `@/lib/tmdb/images`.
- `Heading` only implements `as="h2"`; `h1` and `h3`–`h6` render empty elements and drop their children. Page titles use a raw `<h1>`.
- HeroUI v3 component check: this plan uses `Toast` / `toast`. **Verified at plan time via `mcp__heroui-react__get_component_docs(["Toast"])`: HeroUI v3 ships `Toast` with an imperative `toast()` / `toast.success()` API that requires a `<Toast.Provider />` mounted once at the app root.** Re-check the docs before writing `ShareButton.tsx` and `providers.tsx` in case the API moved.
- No new npm dependencies.
- Commit after every task with the message given; trailer on every commit:
  ```
  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Tasks 2, 3, 4 and 9 also `npm run build`. There is no `typecheck` script; use `npx tsc --noEmit`. `npm test` alone starts Vitest in watch mode — always pass `-- --run`.
- Stage explicit paths only; verify with `git show --stat HEAD`.
- Project path contains a space: always quote `"/Users/moshehaby/Projects/Next JS/watch-wave"`.

---

## The 404 root cause (measured, not assumed)

Measured on `program/discovery-polish` at `2214730` with `npm run build && PORT=3105 npm run start`:

| URL | before |
|---|---|
| `/movies/0` | **200** |
| `/series/0` | 200 |
| `/people/0` | 200 |
| `/movies?list=bogus` | 200 |
| `/movies/genre/999999` | 200 |

Two further builds were run in a throwaway copy of the tree to isolate the cause:

- **Removing only `src/app/loading.tsx`:** `/movies/0`, `/series/0`, `/movies?list=bogus` → **404**. But `/people/0`, `/movies/genre/999999`, `/series/genre/999999` stayed **200** — each of those routes has its *own* `loading.tsx`.
- **Also removing the five per-segment `loading.tsx` files on routes whose required data can call `notFound()`:** every case → **404**, and every valid page (`/`, `/movies/969681`, `/series/51025`, `/people/287`, `/movies/genre/28`, `/search`, `/favorites`) stayed **200**.

**Mechanism.** A `loading.tsx` at *any* segment wraps that segment in a Suspense boundary. Next flushes the response head — status included — the moment the outermost boundary emits its fallback, which happens before the page body has a chance to throw. `notFound()` then degrades to a client-side swap of the not-found UI under an already-sent `200`. `await params` / `await searchParams` do **not** flush: with no boundary above it, a page can await freely and `notFound()` still reaches Next as a real 404.

**Rule this plan follows:** *no Suspense boundary may enclose code that can call `notFound()`.* A `<Suspense>` **inside** a page or view is fine as long as the required data was awaited before it — which is exactly how `/movies?list=`, `/series?list=` and `GenreGridView` are already written.

**Spec deviation (ruled, not open).** Spec §3.5 says the root cause is `src/app/loading.tsx` alone and instructs "remove it and give each route group that lacks one its own `loading.tsx` skeleton". The measurements above show that prescription would leave five routes at 200. This plan therefore **deletes** `loading.tsx` from every 404-capable route instead of adding more, and preserves skeletons by other means. Correctness (a real 404 for search engines and the harness) outranks a route-transition skeleton. See Task 2 for the per-route accounting and Self-review for the full rationale.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `src/lib/params.ts`, `params.test.ts` | `parsePage`, `parseId` | 1 |
| `src/app/movies/genre/[id]/page.tsx`, `src/app/series/genre/[id]/page.tsx`, `src/app/movies/page.tsx`, `src/app/series/page.tsx`, `src/app/search/page.tsx` | switch to `@/lib/params` | 1 |
| `src/app/loading.tsx` + 5 per-route `loading.tsx` | **deleted** (404 fix) | 2 |
| `src/app/page.tsx` | wrap `<Slider>` in `<Suspense>` so home keeps a first-paint skeleton | 2 |
| `src/features/people/PersonHeroSkeleton.tsx`, `src/features/series/{SeasonHeroSkeleton,EpisodeHeroSkeleton,EpisodeListSkeleton}.tsx` | delete if unreferenced after Task 2 | 2 |
| `src/lib/metadata.ts`, `metadata.test.ts` | `buildMetadata`, `siteUrl`, `SITE_NAME`, `DEFAULT_DESCRIPTION` | 3 |
| 9 existing `page.tsx` files | `generateMetadata` export | 3 |
| `src/app/sitemap.ts`, `sitemap.test.ts`, `src/app/robots.ts`, `robots.test.ts` | `sitemap.xml`, `robots.txt` | 4 |
| `src/features/media/MediaCard.tsx`, `MediaCard.test.tsx` | card gains a sibling overlay `next/link` `Link` (not a wrapper) | 5 |
| `src/lib/types/recent.ts`, `src/lib/types/index.ts` | `RecentItem`, `RECENT_KEY`, `RECENT_MAX`, `RECENT_DISPLAY` | 6 |
| `src/lib/recent.ts`, `recent.test.ts` | `pickSummary`, `mergeRecent`, `readRecent`, `recordRecent` | 6 |
| `src/hooks/useIsHydrated.ts`, `src/hooks/useCurrentUser.ts` | extract the shared hydration hook | 7 |
| `src/features/media/RecentlyViewed.tsx` + test, `RecordRecentlyViewed.tsx` + test | home row + detail-page recorder | 7 |
| `src/app/page.tsx`, `MovieDetailsView.tsx`, `SeriesDetailsView.tsx` | mount them | 7 |
| `src/features/common/ShareButton.tsx` + test, `src/providers/providers.tsx` | share button + `<Toast.Provider />` | 8 |
| `scripts/visual/behavior.mjs`, `README.md`, `baseline/*` | checks 33–37, manifest re-splice | 9 |
| `CLAUDE.md` | routes, data flow, metadata helper, 404 note | 10 |

---

## Merge notes (for the merge agent)

Every shared-file edit D makes, with its anchor:

1. `src/app/page.tsx` — `<Slider …/>` is wrapped in a `<Suspense fallback={<BillboardSkeleton />}>` (Task 2), and `<RecentlyViewed />` is inserted as the **first child** of `<Container className="flex flex-col gap-12">` (Task 7). A inserts its "Trending This Week" `MediaGrid` as the first child of the same `Container`; per the brief, A's trending row goes **first** and `<RecentlyViewed />` **second**. If both are present, order is: trending row, then `<RecentlyViewed />`, then the existing `movieRows`/`seriesRows` maps.
2. `src/features/movies/MovieDetailsView.tsx` / `src/features/series/SeriesDetailsView.tsx` — two inserts each, no reordering:
   - `<RecordRecentlyViewed media={…} />` as the first child of the outer `<div className="flex flex-col gap-8 ">`, immediately above the `<div className="relative">` hero wrapper.
   - `<ShareButton …/>` on the line immediately after the closing `/>` of `<DetailFavoriteButton … />`, still inside `<div className="relative">`.
3. `src/lib/types/index.ts` — one line, `export * from "./recent";`, appended at the end.
4. `src/providers/providers.tsx` — one line, `<Toast.Provider />`, as the first child inside `<AriaRouterProvider>`.
5. `src/hooks/useCurrentUser.ts` — the private `useIsHydrated` / `subscribeToNothing` block is deleted and replaced by `import { useIsHydrated } from "@/hooks/useIsHydrated";`. No other sub-project touches this file.
6. `src/features/media/MediaCard.tsx` — D is the only sub-project that edits it.
7. `src/app/paths.ts` — **D adds nothing.**
8. `src/lib/tmdb/types.raw.ts` — **D adds nothing.**
9. After the merge, add `generateMetadata` (using D's `buildMetadata`) to A's `/trending`, B's `/people`, and C's `/keywords/[id]` and `/networks/[id]` pages, and confirm none of those new routes ships a `loading.tsx` if its required data can `notFound()` (C's keyword and network headers can). `app/sitemap.ts` already lists `/trending` and `/people`.

---

### Task 1: Shared page-param parsing (`src/lib/params.ts`)

Two identical private `parsePage` copies live in the genre pages, and the list/search pages call bare `parseInt`, which yields `NaN` for `?page=abc` and forwards it to TMDB. This task centralises both helpers and switches all five callers.

**Files:**
- Create: `src/lib/params.ts`, `src/lib/params.test.ts`
- Modify: `src/app/movies/genre/[id]/page.tsx`, `src/app/series/genre/[id]/page.tsx`, `src/app/movies/page.tsx`, `src/app/series/page.tsx`, `src/app/search/page.tsx`

**Interfaces:**
- Consumes: nothing.
- Produces:
  ```ts
  // @/lib/params
  export function parsePage(raw: string | undefined): number;      // always >= 1
  export function parseId(raw: string | undefined): number | null; // strict /^\d+$/
  ```

- [ ] **Step 1: Write the failing test**

Create `src/lib/params.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseId, parsePage } from "@/lib/params";

describe("parsePage", () => {
  it("defaults to 1 for a missing, empty or non-numeric value", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("NaN")).toBe(1);
  });

  it("clamps zero and negative values up to 1", () => {
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-3")).toBe(1);
  });

  it("floors fractional values", () => {
    expect(parsePage("2.9")).toBe(2);
    expect(parsePage("1.0")).toBe(1);
  });

  it("passes plain positive integers through", () => {
    expect(parsePage("2")).toBe(2);
    expect(parsePage("500")).toBe(500);
  });

  it("rejects Infinity, which Number() otherwise accepts", () => {
    expect(parsePage("Infinity")).toBe(1);
    expect(parsePage("-Infinity")).toBe(1);
  });

  it("accepts JS numeric-literal syntax, unlike parseId", () => {
    // Deliberate: a page number is only ever forwarded to TMDB as a number,
    // so exotic-but-finite syntax is harmless. An id selects a resource, so
    // parseId stays strict. This mirrors the behaviour the genre pages
    // already shipped.
    expect(parsePage("1e1")).toBe(10);
  });
});

describe("parseId", () => {
  it("returns the number for a run of digits", () => {
    expect(parseId("0")).toBe(0);
    expect(parseId("28")).toBe(28);
    expect(parseId("969681")).toBe(969681);
  });

  it("returns null for anything that is not exactly digits", () => {
    expect(parseId(undefined)).toBeNull();
    expect(parseId("")).toBeNull();
    expect(parseId("abc")).toBeNull();
    expect(parseId("1e1")).toBeNull();
    expect(parseId("1.0")).toBeNull();
    expect(parseId("-1")).toBeNull();
    expect(parseId(" 28")).toBeNull();
    expect(parseId("28 ")).toBeNull();
    expect(parseId("0x1c")).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

```bash
npm test -- --run src/lib/params.test.ts
```
Expected: FAIL — `Failed to resolve import "@/lib/params"`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/params.ts`:

```ts
/**
 * Shared parsing for the `?page=` search param and for numeric route
 * segments. Both were previously duplicated per page (`parsePage` verbatim in
 * the two genre pages, a bare `parseInt` in the list and search pages).
 *
 * The two helpers are deliberately asymmetric:
 *
 * - `parsePage` is lenient. A page number is only ever forwarded to TMDB as a
 *   number, so anything finite is safe; anything else falls back to page 1
 *   rather than sending `NaN` upstream.
 * - `parseId` is strict. An id selects a resource, so `Number()`'s acceptance
 *   of full JS numeric-literal syntax would let `/movies/genre/1e1` silently
 *   resolve genre 10. Callers map a `null` to `notFound()`.
 */

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. */
export function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

/** A run of ASCII digits and nothing else, else `null`. */
export function parseId(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  return Number(raw);
}
```

- [ ] **Step 4: Run the test and verify it passes**

```bash
npm test -- --run src/lib/params.test.ts
```
Expected: PASS, 8 tests.

- [ ] **Step 5: Switch the two genre pages**

Replace the whole of `src/app/movies/genre/[id]/page.tsx` with:

```tsx
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { parseId, parsePage } from "@/lib/params";

export default async function MovieGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page } = await searchParams;

  const genreId = parseId(id);
  if (genreId === null) notFound();

  return <GenreGridView mediaType="movie" genreId={genreId} page={parsePage(page)} />;
}
```

Replace the whole of `src/app/series/genre/[id]/page.tsx` with:

```tsx
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { parseId, parsePage } from "@/lib/params";

export default async function SeriesGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page } = await searchParams;

  const genreId = parseId(id);
  if (genreId === null) notFound();

  return <GenreGridView mediaType="tv" genreId={genreId} page={parsePage(page)} />;
}
```

- [ ] **Step 6: Switch the list and search pages**

In `src/app/movies/page.tsx`, add the import next to the existing `import { listTitle } from "@/lib/utils";` line:

```tsx
import { parsePage } from "@/lib/params";
```

and replace the line `  const page = pageParam ? parseInt(pageParam) : 1;` with:

```tsx
  const page = parsePage(pageParam);
```

Make the identical two edits in `src/app/series/page.tsx` (same `parseInt` line, same import position).

In `src/app/search/page.tsx`, add the import after `import SearchView from "@/features/search/SearchView";`:

```tsx
import { parsePage } from "@/lib/params";
```

and replace `  const page = pageParam ? parseInt(pageParam) : 1;` with:

```tsx
  const page = parsePage(pageParam);
```

- [ ] **Step 7: Verify no local `parsePage` or raw `parseInt` on a page param survives**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
grep -rn "function parsePage" src/ | grep -v "src/lib/params.ts"
grep -rn "parseInt(pageParam)\|parseInt(page)" src/
```
Expected: both commands print nothing.

- [ ] **Step 8: Run the full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
```
Expected: lint clean, no type errors, all tests pass (191 existing + 8 new = 199).

- [ ] **Step 9: Commit**

```bash
git add src/lib/params.ts src/lib/params.test.ts \
  "src/app/movies/genre/[id]/page.tsx" "src/app/series/genre/[id]/page.tsx" \
  src/app/movies/page.tsx src/app/series/page.tsx src/app/search/page.tsx
git commit -m "$(cat <<'EOF'
refactor: extract parsePage/parseId into src/lib/params.ts

Replaces the two verbatim parsePage copies in the genre pages and the bare
parseInt calls in the list and search pages, which forwarded NaN to TMDB for
a non-numeric ?page=.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 2: `notFound()` returns HTTP 404

Read "The 404 root cause" above before starting — the accounting below depends on it.

**Per-route accounting.** Every route that can reach `notFound()` loses its `loading.tsx`; every route that cannot keeps or gains one.

| Route | Can `notFound()`? | `loading.tsx` action | Skeleton after |
|---|---|---|---|
| `/` (home) | no | root file deleted (it covered *all* routes, not just `/`) | **`<Suspense>` around `<Slider>` added in this task**; the five `MediaGrid` rows already have their own |
| `/movies?list=`, `/series?list=` | yes (unknown `list`) | none existed; none added | already: `<Suspense fallback={<ListSkeleton itemsNumber={20} />}>` after the `notFound()` guard |
| `/movies/[id]`, `/series/[id]` | yes (TMDB 404) | none existed; none added | none — the Billboard needs the required fetch; see "Accepted skeleton loss" |
| `/movies/genre/[id]`, `/series/genre/[id]` | yes (unknown id / genre) | **deleted** | already: `<Suspense fallback={<ListSkeleton itemsNumber={20} />}>` inside `GenreGridView`, after the genre is resolved |
| `/people/[id]` | yes (TMDB 404) | **deleted** | partly: `<Suspense fallback={<ListSkeleton itemsNumber={8} />}>` around the filmography survives; the hero does not |
| `/series/[id]/season/[n]` | yes | **deleted** | none — all data is required |
| `…/episode/[e]` | yes | **deleted** | none — all data is required |
| `/search` | no | **kept** | `loading.tsx` (unchanged) |
| `/favorites` | no (redirects) | **kept** | `loading.tsx` (unchanged) |
| `/auth`, `/profiles` | no | none existed; none added | not needed — both are static-shell pages with no blocking TMDB fetch |

**Accepted skeleton loss.** On `/movies/[id]`, `/series/[id]`, the season and episode pages, and the person hero, the page *is* its required data — there is nothing to render until the fetch resolves, so a skeleton could only ever have been shown by streaming a 200 first, which is precisely the bug. Without a `loading.tsx`, Next's router keeps the previous page on screen during a client-side navigation and the browser keeps the previous document during a hard navigation, so this is a delay, not a blank screen. This is the standard App Router trade-off and it is deliberate.

**Files:**
- Delete: `src/app/loading.tsx`, `src/app/people/[id]/loading.tsx`, `src/app/movies/genre/[id]/loading.tsx`, `src/app/series/genre/[id]/loading.tsx`, `src/app/series/[id]/season/[seasonNumber]/loading.tsx`, `src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/loading.tsx`
- Create: `src/components/BillboardSkeleton.tsx`
- Modify: `src/app/page.tsx`
- Possibly delete (Step 5 decides): `src/features/people/PersonHeroSkeleton.tsx`, `src/features/series/SeasonHeroSkeleton.tsx`, `src/features/series/EpisodeHeroSkeleton.tsx`, `src/features/series/EpisodeListSkeleton.tsx`

**Interfaces:**
- Consumes: nothing.
- Produces: `export default function BillboardSkeleton(): JSX.Element` from `@/components/BillboardSkeleton` — an `h-[80dvh]` placeholder matching `Slider`'s rendered height.

- [ ] **Step 1: Reproduce the bug and record the "before" numbers**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
npm run build
PORT=3105 npm run start &
sleep 7
for u in /movies/0 /series/0 /people/0 "/movies?list=bogus" /movies/genre/999999 \
         /series/genre/999999 /series/1399/season/99 /series/1399/season/1/episode/999; do
  printf "%-40s %s\n" "$u" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3105$u")"
done
kill $(lsof -ti:3105)
```
Expected: **every line prints `200`**. If any already prints 404, stop and re-read "The 404 root cause" — the tree has drifted from what this plan was written against.

- [ ] **Step 2: Delete the six `loading.tsx` files**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
git rm src/app/loading.tsx \
  "src/app/people/[id]/loading.tsx" \
  "src/app/movies/genre/[id]/loading.tsx" \
  "src/app/series/genre/[id]/loading.tsx" \
  "src/app/series/[id]/season/[seasonNumber]/loading.tsx" \
  "src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/loading.tsx"
```

Confirm only the two safe ones remain:

```bash
find src/app -name loading.tsx | sort
```
Expected exactly:
```
src/app/favorites/loading.tsx
src/app/search/loading.tsx
```

- [ ] **Step 3: Give the home page its own first-paint skeleton**

`src/app/page.tsx`'s five `MediaGrid` rows are already each inside a `<Suspense>`, but `<Slider>` is not — with the root `loading.tsx` gone, home would block on `getMovies("trending")` before sending any HTML. Home can never call `notFound()`, so a Suspense boundary there is safe and is what keeps home's first paint instant.

Create `src/components/BillboardSkeleton.tsx`:

```tsx
"use client";
import React from "react";
import { Skeleton } from "@heroui/react";

/**
 * Stand-in for the home page's <Slider>, which renders a Swiper of full-bleed
 * billboards at h-[80dvh]. Matching that height keeps the page from jumping
 * when the real slider streams in.
 */
function BillboardSkeleton() {
  return <Skeleton className="h-[80dvh] w-full rounded-none bg-[#27272a]" />;
}

export default BillboardSkeleton;
```

In `src/app/page.tsx`, add these two imports next to the existing ones:

```tsx
import BillboardSkeleton from "@/components/BillboardSkeleton";
```

(`Suspense` is already imported from `react`.)

Then replace this single line:

```tsx
      <Slider fetchItems={() => getMovies("trending")} />
```

with:

```tsx
      <Suspense fallback={<BillboardSkeleton />}>
        <Slider fetchItems={() => getMovies("trending")} />
      </Suspense>
```

- [ ] **Step 4: Rebuild and verify every 404 case**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
npm run build
PORT=3105 npm run start &
sleep 7
echo "--- must be 404 ---"
for u in /movies/0 /series/0 /people/0 "/movies?list=bogus" "/series?list=bogus" \
         /movies/genre/999999 /series/genre/999999 /movies/genre/abc \
         /series/1399/season/99 /series/1399/season/1/episode/999; do
  printf "%-40s %s\n" "$u" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3105$u")"
done
echo "--- must be 200 ---"
for u in / /movies/969681 /series/51025 /people/287 /movies/genre/28 /series/genre/18 \
         "/movies?list=popular" /series/1399/season/1 /series/1399/season/1/episode/1 \
         /search /favorites; do
  printf "%-40s %s\n" "$u" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3105$u")"
done
kill $(lsof -ti:3105)
```
Expected: the first block is all `404`, the second block is all `200`. If any "must be 404" line still shows 200, a Suspense boundary still encloses that route's `notFound()` — find it with `find src/app -name loading.tsx` and by checking whether the view awaits its required data *before* any `<Suspense>`.

- [ ] **Step 5: Remove skeleton components that are now unreferenced**

The deleted `loading.tsx` files were the only importers of several skeletons. Check each and delete only the ones with zero remaining importers:

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
for c in PersonHeroSkeleton SeasonHeroSkeleton EpisodeHeroSkeleton EpisodeListSkeleton; do
  echo "--- $c ---"
  grep -rn "$c" src/ --include="*.tsx" | grep -v "src/features/.*/$c.tsx:"
done
```

For each component whose block prints nothing, `git rm` its file. At plan time that is `PersonHeroSkeleton`, `SeasonHeroSkeleton`, `EpisodeHeroSkeleton` and `EpisodeListSkeleton` — but run the grep rather than trusting this list, and keep any component another file still imports. Git history retains the deleted files if a later sub-project wants them back as in-view fallbacks.

- [ ] **Step 6: Run the full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```
Expected: all clean. `npm run build`'s route table must still list every route (nothing was removed, only loading UI).

- [ ] **Step 7: Commit**

```bash
git add -A src/app src/components/BillboardSkeleton.tsx src/features
git commit -m "$(cat <<'EOF'
fix: return HTTP 404 from notFound() instead of a streamed 200

A loading.tsx at any segment wraps that segment in a Suspense boundary, and
Next flushes the response head as soon as the outermost boundary emits its
fallback — before the page body can throw. notFound() then degraded to a
client-side swap under an already-sent 200.

Measured before: /movies/0, /series/0, /people/0, /movies?list=bogus and both
genre pages all returned 200. Removing only the root loading.tsx fixed the
first three; the genre and person routes needed their own loading.tsx removed
too. All ten 404 cases now return 404 and every valid page still returns 200.

Skeletons are preserved as in-view <Suspense> fallbacks wherever the required
data has already resolved (list pages, genre grid, person filmography) and a
new BillboardSkeleton keeps the home page's first paint instant. /search and
/favorites keep their loading.tsx — neither can call notFound().

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 3: `buildMetadata` and `generateMetadata` on every page

**Files:**
- Create: `src/lib/metadata.ts`, `src/lib/metadata.test.ts`
- Modify: `src/app/movies/[id]/page.tsx`, `src/app/series/[id]/page.tsx`, `src/app/series/[id]/season/[seasonNumber]/page.tsx`, `src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/page.tsx`, `src/app/people/[id]/page.tsx`, `src/app/movies/genre/[id]/page.tsx`, `src/app/series/genre/[id]/page.tsx`, `src/app/search/page.tsx`, `src/app/movies/page.tsx`, `src/app/series/page.tsx`

**Interfaces:**
- Consumes: `backdropUrl` (`@/lib/tmdb/images`), `parseId`/`parsePage` (`@/lib/params`), the existing TMDB getters, `listTitle` (`@/lib/utils`).
- Produces:
  ```ts
  // @/lib/metadata
  export const SITE_NAME = "Watch Wave";
  export const DEFAULT_DESCRIPTION: string;
  export function siteUrl(): string;            // NEXT_PUBLIC_SITE_URL, else http://localhost:3000, no trailing slash
  export interface BuildMetadataInput {
    title: string;
    description?: string | null;
    image?: string | null;                      // a TMDB backdrop path like "/abc.jpg"
  }
  export function buildMetadata(input: BuildMetadataInput): Metadata;
  ```

- [ ] **Step 1: Write the failing test**

Create `src/lib/metadata.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildMetadata, DEFAULT_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/metadata";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("buildMetadata", () => {
  it("suffixes the title with the site name", () => {
    expect(buildMetadata({ title: "Spider-Man" }).title).toBe("Spider-Man | Watch Wave");
    expect(SITE_NAME).toBe("Watch Wave");
  });

  it("falls back to the default description when none is given or it is blank", () => {
    expect(buildMetadata({ title: "X" }).description).toBe(DEFAULT_DESCRIPTION);
    expect(buildMetadata({ title: "X", description: "" }).description).toBe(DEFAULT_DESCRIPTION);
    expect(buildMetadata({ title: "X", description: "   " }).description).toBe(DEFAULT_DESCRIPTION);
    expect(buildMetadata({ title: "X", description: null }).description).toBe(DEFAULT_DESCRIPTION);
  });

  it("uses the given description when it has content", () => {
    expect(buildMetadata({ title: "X", description: "An overview." }).description).toBe(
      "An overview.",
    );
  });

  it("builds a w780 openGraph image from a TMDB backdrop path", () => {
    const meta = buildMetadata({ title: "X", image: "/back.jpg" });
    expect(meta.openGraph?.images).toEqual([
      { url: "https://image.tmdb.org/t/p/w780/back.jpg" },
    ]);
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("omits openGraph images and downgrades the twitter card when there is no backdrop", () => {
    const meta = buildMetadata({ title: "X", image: null });
    expect(meta.openGraph?.images).toBeUndefined();
    expect(meta.twitter).toMatchObject({ card: "summary" });
  });

  it("repeats the title and description into openGraph and twitter", () => {
    const meta = buildMetadata({ title: "X", description: "D" });
    expect(meta.openGraph).toMatchObject({
      title: "X | Watch Wave",
      description: "D",
      siteName: "Watch Wave",
      type: "website",
    });
    expect(meta.twitter).toMatchObject({ title: "X | Watch Wave", description: "D" });
  });
});

describe("siteUrl", () => {
  it("falls back to localhost when NEXT_PUBLIC_SITE_URL is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(siteUrl()).toBe("http://localhost:3000");
  });

  it("uses NEXT_PUBLIC_SITE_URL when set", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
    expect(siteUrl()).toBe("https://watch-wave.example");
  });

  it("strips a trailing slash so callers can always concatenate a path", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example/");
    expect(siteUrl()).toBe("https://watch-wave.example");
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

```bash
npm test -- --run src/lib/metadata.test.ts
```
Expected: FAIL — `Failed to resolve import "@/lib/metadata"`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/metadata.ts`:

```ts
import type { Metadata } from "next";
import { backdropUrl } from "@/lib/tmdb/images";

export const SITE_NAME = "Watch Wave";

export const DEFAULT_DESCRIPTION =
  "A user-friendly platform where movie and TV show enthusiasts can easily access information about their favorite entertainment content.";

/**
 * Absolute origin for sitemap.xml and robots.txt, with no trailing slash so
 * callers can always concatenate a path that starts with "/".
 *
 * Read at request time rather than inlined through next.config.js's `env`
 * block: sitemap.ts and robots.ts are server-rendered, so changing the value
 * on Vercel takes effect without a rebuild.
 */
export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const base = raw && raw.length > 0 ? raw : "http://localhost:3000";
  return base.replace(/\/+$/, "");
}

export interface BuildMetadataInput {
  title: string;
  /** A TMDB overview. Blank or null falls back to DEFAULT_DESCRIPTION. */
  description?: string | null;
  /** A TMDB backdrop path such as "/abc.jpg", not a full URL. */
  image?: string | null;
}

/**
 * The single source of page metadata. Every page's `generateMetadata` funnels
 * through this so the "<Name> | Watch Wave" title pattern, the description
 * fallback and the openGraph/twitter shape stay identical across the app.
 */
export function buildMetadata({ title, description, image }: BuildMetadataInput): Metadata {
  const fullTitle = `${title} | ${SITE_NAME}`;
  const trimmed = description?.trim();
  const text = trimmed && trimmed.length > 0 ? trimmed : DEFAULT_DESCRIPTION;
  const imageUrl = backdropUrl(image ?? null, "w780");

  return {
    title: fullTitle,
    description: text,
    openGraph: {
      title: fullTitle,
      description: text,
      siteName: SITE_NAME,
      type: "website",
      images: imageUrl ? [{ url: imageUrl }] : undefined,
    },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title: fullTitle,
      description: text,
      images: imageUrl ? [imageUrl] : undefined,
    },
  };
}
```

- [ ] **Step 4: Run the test and verify it passes**

```bash
npm test -- --run src/lib/metadata.test.ts
```
Expected: PASS, 9 tests. If the `w780` assertion fails, check `backdropUrl`'s signature in `src/lib/tmdb/images.ts` — it takes `(path, size?)` and returns `null` for a null path.

- [ ] **Step 5: Add `generateMetadata` to the two detail pages**

Every `generateMetadata` in this task follows one rule: **it never throws.** The required fetch is `.catch(() => null)`-ed and a null result yields a generic title, leaving the page body to call `notFound()` and produce the real 404 (Task 2). Next dedupes `fetch` within a request, so the getter called here and the one called by the view are one network call.

Replace the whole of `src/app/movies/[id]/page.tsx` with:

```tsx
import type { Metadata } from "next";
import MovieDetailsView from "@/features/movies/MovieDetailsView";
import { buildMetadata } from "@/lib/metadata";
import { getMovieDetails } from "@/lib/tmdb/movies";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  // Never throws: a TMDB 404 (or any other failure) yields generic metadata
  // and the page body below is what turns the missing movie into a real 404.
  const movie = await getMovieDetails(id).catch(() => null);
  if (!movie) return buildMetadata({ title: "Movie" });
  return buildMetadata({
    title: movie.title,
    description: movie.overview,
    image: movie.backdropPath,
  });
}

export default async function MovieDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MovieDetailsView id={id} />;
}
```

Replace the whole of `src/app/series/[id]/page.tsx` with:

```tsx
import type { Metadata } from "next";
import SeriesDetailsView from "@/features/series/SeriesDetailsView";
import { buildMetadata } from "@/lib/metadata";
import { getTvShowDetails } from "@/lib/tmdb/series";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const show = await getTvShowDetails(id).catch(() => null);
  if (!show) return buildMetadata({ title: "Series" });
  return buildMetadata({
    title: show.title,
    description: show.overview,
    image: show.backdropPath,
  });
}

export default async function SeriesDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SeriesDetailsView id={id} />;
}
```

- [ ] **Step 6: Add `generateMetadata` to the season and episode pages**

Replace the whole of `src/app/series/[id]/season/[seasonNumber]/page.tsx` with:

```tsx
import type { Metadata } from "next";
import SeasonView from "@/features/series/SeasonView";
import { buildMetadata } from "@/lib/metadata";
import { parseId } from "@/lib/params";
import { getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string }>;
}): Promise<Metadata> {
  const { id, seasonNumber } = await params;
  const parsed = parseId(seasonNumber);
  if (parsed === null) return buildMetadata({ title: "Season" });

  const [show, season] = await Promise.all([
    getTvShowDetails(id).catch(() => null),
    getSeasonDetails(id, parsed).catch(() => null),
  ]);
  if (!show || !season) return buildMetadata({ title: "Season" });

  return buildMetadata({
    title: `${show.title} — ${season.name}`,
    description: season.overview || show.overview,
    image: show.backdropPath,
  });
}

export default async function SeasonPage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string }>;
}) {
  const { id, seasonNumber } = await params;
  return <SeasonView seriesId={id} seasonNumber={seasonNumber} />;
}
```

Replace the whole of `src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/page.tsx` with:

```tsx
import type { Metadata } from "next";
import EpisodeView from "@/features/series/EpisodeView";
import { buildMetadata } from "@/lib/metadata";
import { parseId } from "@/lib/params";
import { getEpisodeDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string; episodeNumber: string }>;
}): Promise<Metadata> {
  const { id, seasonNumber, episodeNumber } = await params;
  const season = parseId(seasonNumber);
  const number = parseId(episodeNumber);
  if (season === null || number === null) return buildMetadata({ title: "Episode" });

  const [show, episode] = await Promise.all([
    getTvShowDetails(id).catch(() => null),
    getEpisodeDetails(id, season, number).catch(() => null),
  ]);
  if (!show || !episode) return buildMetadata({ title: "Episode" });

  return buildMetadata({
    title: `${show.title} — S${season}E${number} ${episode.name}`,
    description: episode.overview || show.overview,
    image: show.backdropPath,
  });
}

export default async function EpisodePage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string; episodeNumber: string }>;
}) {
  const { id, seasonNumber, episodeNumber } = await params;
  return (
    <EpisodeView seriesId={id} seasonNumber={seasonNumber} episodeNumber={episodeNumber} />
  );
}
```

Before running this, confirm the exact signature of `getEpisodeDetails` and the field names on `SeasonDetails` / `EpisodeDetails`:

```bash
grep -n "export async function getSeasonDetails\|export async function getEpisodeDetails" src/lib/tmdb/seasons.ts
grep -n "interface SeasonDetails\|interface EpisodeDetails" -A 12 src/lib/types/series.ts
```
`EpisodeView` already calls `getEpisodeDetails(seriesId, season, number)`, so the three-argument form is correct; adjust the `name`/`overview` property names above if the grep shows different ones.

- [ ] **Step 7: Add `generateMetadata` to the person page**

Replace the whole of `src/app/people/[id]/page.tsx` with:

```tsx
import type { Metadata } from "next";
import PersonView from "@/features/people/PersonView";
import { buildMetadata } from "@/lib/metadata";
import { getPerson } from "@/lib/tmdb/people";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const person = await getPerson(id).catch(() => null);
  if (!person) return buildMetadata({ title: "Person" });
  return buildMetadata({ title: person.name, description: person.biography });
}

export default async function PersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PersonView id={id} />;
}
```

Confirm the biography field name first:

```bash
grep -n "interface Person" -A 14 src/lib/types/person.ts
```
If the mapped field is not `biography`, use whatever the grep shows. No `image` is passed: TMDB people have a profile photo, not a backdrop, and `buildMetadata`'s `image` is documented as a backdrop path.

- [ ] **Step 8: Add `generateMetadata` to the two genre pages**

In `src/app/movies/genre/[id]/page.tsx`, add these imports above the existing ones:

```tsx
import type { Metadata } from "next";
import { buildMetadata } from "@/lib/metadata";
import { getMovieGenres } from "@/lib/tmdb/genres";
```

and insert this export directly above `export default async function MovieGenrePage`:

```tsx
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const genreId = parseId(id);
  if (genreId === null) return buildMetadata({ title: "Movies by genre" });

  const genres = await getMovieGenres().catch(() => []);
  const genre = genres.find((g) => g.id === genreId);
  if (!genre) return buildMetadata({ title: "Movies by genre" });

  return buildMetadata({
    title: `${genre.name} Movies`,
    description: `Browse ${genre.name.toLowerCase()} movies on ${"Watch Wave"}.`,
  });
}
```

Do the same in `src/app/series/genre/[id]/page.tsx`, with `getTvGenres` instead of `getMovieGenres` and these two strings changed:

```tsx
import { getTvGenres } from "@/lib/tmdb/genres";
```

```tsx
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const genreId = parseId(id);
  if (genreId === null) return buildMetadata({ title: "Series by genre" });

  const genres = await getTvGenres().catch(() => []);
  const genre = genres.find((g) => g.id === genreId);
  if (!genre) return buildMetadata({ title: "Series by genre" });

  return buildMetadata({
    title: `${genre.name} Series`,
    description: `Browse ${genre.name.toLowerCase()} series on ${"Watch Wave"}.`,
  });
}
```

Replace the `${"Watch Wave"}` placeholders with `${SITE_NAME}` and add `SITE_NAME` to the `@/lib/metadata` import in both files — written this way so the string is never duplicated:

```tsx
import { buildMetadata, SITE_NAME } from "@/lib/metadata";
```

```tsx
    description: `Browse ${genre.name.toLowerCase()} movies on ${SITE_NAME}.`,
```

- [ ] **Step 9: Add `generateMetadata` to the search and list pages**

In `src/app/search/page.tsx`, add above the existing `export const dynamic` line:

```tsx
import type { Metadata } from "next";
import { buildMetadata } from "@/lib/metadata";
```

and insert this export directly above `export default async function SearchPage`:

```tsx
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}): Promise<Metadata> {
  const { q } = await searchParams;
  const query = (q ?? "").trim();
  return buildMetadata({
    title: query ? `Search results for “${query}”` : "Search",
  });
}
```

In `src/app/movies/page.tsx`, add:

```tsx
import type { Metadata } from "next";
import { buildMetadata } from "@/lib/metadata";
```

and insert above `async function MoviesPage`:

```tsx
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ list?: string }>;
}): Promise<Metadata> {
  const { list } = await searchParams;
  if (!list || !isMovieListKind(list)) return buildMetadata({ title: "Movies" });
  return buildMetadata({ title: `${listTitle(list)} Movies` });
}
```

(`isMovieListKind` and `listTitle` are already imported in that file.)

In `src/app/series/page.tsx`, insert the same imports and:

```tsx
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ list?: string }>;
}): Promise<Metadata> {
  const { list } = await searchParams;
  if (!list || !isTvListKind(list)) return buildMetadata({ title: "Series" });
  return buildMetadata({ title: `${listTitle(list)} Series` });
}
```

- [ ] **Step 10: Confirm all nine pages export `generateMetadata`**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
grep -rln "export async function generateMetadata" src/app | sort
```
Expected exactly nine paths:
```
src/app/movies/[id]/page.tsx
src/app/movies/genre/[id]/page.tsx
src/app/movies/page.tsx
src/app/people/[id]/page.tsx
src/app/search/page.tsx
src/app/series/[id]/page.tsx
src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/page.tsx
src/app/series/[id]/season/[seasonNumber]/page.tsx
src/app/series/genre/[id]/page.tsx
```
Also confirm none of them can throw:
```bash
grep -rn "generateMetadata" -A 30 src/app | grep -c "catch(() => null)\|catch(() => \[\])"
```
Expected: at least 11 (every TMDB call inside a `generateMetadata` is caught).

- [ ] **Step 11: Verify the titles render and 404s still work**

```bash
npm run build
PORT=3105 npm run start &
sleep 7
for u in /movies/969681 /series/51025 /people/287 /movies/genre/28 "/movies?list=popular" \
         "/search?q=matrix" /series/1399/season/1 /series/1399/season/1/episode/1; do
  printf "%-40s %s\n" "$u" "$(curl -s "http://localhost:3105$u" | grep -o '<title>[^<]*</title>' | head -1)"
done
echo "--- 404s must still be 404 after adding generateMetadata ---"
for u in /movies/0 /people/0 "/movies?list=bogus" /movies/genre/999999; do
  printf "%-40s %s\n" "$u" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3105$u")"
done
curl -s http://localhost:3105/movies/969681 | grep -o 'property="og:image" content="[^"]*"' | head -1
kill $(lsof -ti:3105)
```
Expected: every title ends in `| Watch Wave` and names the resource; all four status codes are `404`; the `og:image` line points at an `image.tmdb.org/t/p/w780/...` URL.

- [ ] **Step 12: Run the full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```
Expected: all clean; tests now 208.

- [ ] **Step 13: Commit**

```bash
git add src/lib/metadata.ts src/lib/metadata.test.ts src/app
git commit -m "$(cat <<'EOF'
feat: add generateMetadata to every page via buildMetadata

src/lib/metadata.ts centralises the "<Name> | Watch Wave" title pattern, the
description fallback and the w780 openGraph/twitter image. Every page's
generateMetadata catches its TMDB call and returns generic metadata on
failure, so a missing resource still reaches notFound() and returns a real
404 rather than throwing inside metadata resolution.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 4: `sitemap.xml` and `robots.txt`

**Files:**
- Create: `src/app/sitemap.ts`, `src/app/sitemap.test.ts`, `src/app/robots.ts`, `src/app/robots.test.ts`

**Interfaces:**
- Consumes: `siteUrl` (`@/lib/metadata`), `paths` (`@/app/paths`), `MOVIE_LISTS` (`@/lib/tmdb/movies`), `TV_LISTS` (`@/lib/tmdb/series`), `getMovieGenres`/`getTvGenres` (`@/lib/tmdb/genres`).
- Produces: `export default async function sitemap(): Promise<MetadataRoute.Sitemap>`, `export default function robots(): MetadataRoute.Robots`.

- [ ] **Step 1: Write the failing tests**

Create `src/app/sitemap.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/tmdb/genres", () => ({
  getMovieGenres: vi.fn(),
  getTvGenres: vi.fn(),
}));

import sitemap from "@/app/sitemap";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";

const mockedMovieGenres = vi.mocked(getMovieGenres);
const mockedTvGenres = vi.mocked(getTvGenres);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
  mockedMovieGenres.mockResolvedValue([{ id: 28, name: "Action" }]);
  mockedTvGenres.mockResolvedValue([{ id: 18, name: "Drama" }]);
});

async function urls() {
  return (await sitemap()).map((entry) => entry.url);
}

describe("sitemap", () => {
  it("lists the static routes named in the spec", async () => {
    const list = await urls();
    for (const path of ["/", "/movies", "/series", "/people", "/trending", "/search"]) {
      expect(list).toContain(`https://watch-wave.example${path}`);
    }
  });

  it("lists every movie and series ?list= kind", async () => {
    const list = await urls();
    for (const kind of ["trending", "popular", "top_rated", "upcoming", "now_playing"]) {
      expect(list).toContain(`https://watch-wave.example/movies?list=${kind}`);
    }
    for (const kind of ["trending", "popular", "top_rated", "on_the_air", "airing_today"]) {
      expect(list).toContain(`https://watch-wave.example/series?list=${kind}`);
    }
  });

  it("lists a genre page per media type from the live catalogue", async () => {
    const list = await urls();
    expect(list).toContain("https://watch-wave.example/movies/genre/28");
    expect(list).toContain("https://watch-wave.example/series/genre/18");
  });

  it("still returns the static routes when the genre catalogue fetch fails", async () => {
    mockedMovieGenres.mockRejectedValue(new Error("upstream down"));
    mockedTvGenres.mockRejectedValue(new Error("upstream down"));
    const list = await urls();
    expect(list).toContain("https://watch-wave.example/");
    expect(list.some((u) => u.includes("/genre/"))).toBe(false);
  });

  it("emits no duplicate URLs and gives every entry a lastModified", async () => {
    const entries = await sitemap();
    const list = entries.map((e) => e.url);
    expect(new Set(list).size).toBe(list.length);
    expect(entries.every((e) => e.lastModified instanceof Date)).toBe(true);
  });

  it("falls back to localhost when NEXT_PUBLIC_SITE_URL is unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(await urls()).toContain("http://localhost:3000/");
  });
});
```

Create `src/app/robots.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
});

describe("robots", () => {
  it("allows everything except the private and API routes", () => {
    const rule = robots().rules;
    expect(rule).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/auth", "/profiles", "/favorites"],
    });
  });

  it("points at the sitemap on the configured origin", () => {
    expect(robots().sitemap).toBe("https://watch-wave.example/sitemap.xml");
  });

  it("falls back to localhost when NEXT_PUBLIC_SITE_URL is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(robots().sitemap).toBe("http://localhost:3000/sitemap.xml");
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

```bash
npm test -- --run src/app/sitemap.test.ts src/app/robots.test.ts
```
Expected: FAIL — `Failed to resolve import "@/app/sitemap"` and `"@/app/robots"`.

- [ ] **Step 3: Write `src/app/sitemap.ts`**

```ts
import type { MetadataRoute } from "next";
import { paths } from "@/app/paths";
import { siteUrl } from "@/lib/metadata";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import { MOVIE_LISTS } from "@/lib/tmdb/movies";
import { TV_LISTS } from "@/lib/tmdb/series";

/**
 * Routes that exist regardless of TMDB.
 *
 * `/trending` (sub-project A) and `/people` (sub-project B) are listed here
 * per spec section 3.3 even though D merges first, so the sitemap is complete
 * the moment the integration branch is whole. Nothing ships to production
 * from D alone — program/discovery-polish only reaches main after A, B and C
 * have merged.
 */
const STATIC_PATHS = ["/", "/movies", "/series", "/people", "/trending", "/search"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const lastModified = new Date();

  // The genre catalogue is an optional input: a TMDB outage must degrade the
  // sitemap to its static routes, never fail the request.
  const [movieGenres, tvGenres] = await Promise.all([
    getMovieGenres().catch((e: unknown) => {
      console.warn("movie genre catalogue unavailable for the sitemap", e);
      return [];
    }),
    getTvGenres().catch((e: unknown) => {
      console.warn("tv genre catalogue unavailable for the sitemap", e);
      return [];
    }),
  ]);

  const routes = [
    ...STATIC_PATHS,
    ...Object.keys(MOVIE_LISTS).map((kind) => paths.movies(kind)),
    ...Object.keys(TV_LISTS).map((kind) => paths.series(kind)),
    ...movieGenres.map((genre) => paths.movieGenre(genre.id)),
    ...tvGenres.map((genre) => paths.seriesGenre(genre.id)),
  ];

  // Dedupe defensively: TMDB has been known to repeat a genre id across the
  // movie and tv catalogues, and paths.* could collide if a list kind is ever
  // added twice.
  return [...new Set(routes)].map((route) => ({
    url: `${base}${route}`,
    lastModified,
  }));
}
```

- [ ] **Step 4: Write `src/app/robots.ts`**

```ts
import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Personalised or session-bound routes: nothing here is useful in an
      // index and /favorites redirects to /auth for an anonymous crawler.
      disallow: ["/api/", "/auth", "/profiles", "/favorites"],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
```

- [ ] **Step 5: Run the tests and verify they pass**

```bash
npm test -- --run src/app/sitemap.test.ts src/app/robots.test.ts
```
Expected: PASS, 9 tests. If the movie/series genre dedupe test fails because both catalogues return id 28, that is expected behaviour — `paths.movieGenre(28)` and `paths.seriesGenre(28)` are different strings, so they both survive.

- [ ] **Step 6: Verify the real output**

```bash
npm run build
PORT=3105 npm run start &
sleep 7
curl -s http://localhost:3105/robots.txt
echo "--- sitemap url count ---"
curl -s http://localhost:3105/sitemap.xml | grep -c "<loc>"
curl -s http://localhost:3105/sitemap.xml | grep -o "<loc>[^<]*</loc>" | head -12
kill $(lsof -ti:3105)
```
Expected: `robots.txt` shows `User-Agent: *`, `Allow: /`, four `Disallow:` lines and a `Sitemap: http://localhost:3000/sitemap.xml` line (localhost because `NEXT_PUBLIC_SITE_URL` is unset locally — that is the documented fallback). The sitemap `<loc>` count is roughly 16 static + list routes plus ~19 movie genres and ~16 tv genres, so **50 or more**; the first entries are the static routes.

- [ ] **Step 7: Run the full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```
Expected: all clean. The build's route table now lists `/robots.txt` and `/sitemap.xml`.

- [ ] **Step 8: Commit**

```bash
git add src/app/sitemap.ts src/app/sitemap.test.ts src/app/robots.ts src/app/robots.test.ts
git commit -m "$(cat <<'EOF'
feat: add app/sitemap.ts and app/robots.ts

Base URL comes from NEXT_PUBLIC_SITE_URL with a http://localhost:3000
fallback. The sitemap lists the static routes, every ?list= kind and every
genre page for both media types, degrading to the static routes when the
genre catalogue fetch fails. /trending and /people are listed per spec 3.3
ahead of sub-projects A and B.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 5: `MediaCard` becomes a real link

Today the card is a `<div onClick={() => router.push(...)}>`. That breaks middle-click, Cmd-click, "Copy link address", keyboard activation and every crawler. Wrapping the whole card in a `next/link` `Link` would fix all of that, but `FavoriteButton` renders a real `<button>`, and that button sits inside the card — nesting a `<button>` inside the rendered `<a>` is invalid HTML and a nested-interactive accessibility hazard (a screen reader, and the browser's own hit-testing, can't cleanly resolve a control inside another control).

This task uses a sibling-overlay pattern instead: the outer element stays a plain, non-interactive `<div>` (no `onClick`, no router), and a new absolutely-positioned `<Link>` is added *inside* the `Card`, as a sibling of the favorites overlay and the footer, covering the card and carrying the accessible name via `aria-label`. The favorites `<button>` is never a descendant of the anchor, so there is no nested-interactive markup. Every existing class on the `Card`, image and footer is kept byte-identical, so the pixel baseline does not move, and the `group`/`group-hover` hover effect keeps working because the overlay anchor is still a descendant of the `Card` that carries `group`.

**Files:**
- Modify: `src/features/media/MediaCard.tsx`, `src/features/media/MediaCard.test.tsx`

**Interfaces:**
- Consumes: `mediaHref` (unchanged, still exported from this file — `Billboard.tsx` imports it).
- Produces: unchanged props (`{ media: MediaSummary; initialIsFavorite?: boolean }`); the rendered root is still a plain `<div>` — it now contains a sibling `<a href>` overlay (accessible name = `media.title`) rather than wrapping the whole tree in one.

- [ ] **Step 1: Rewrite the test**

Replace the whole of `src/features/media/MediaCard.test.tsx` with:

```tsx
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MediaCard from "@/features/media/MediaCard";
import type { MediaSummary } from "@/lib/types";

function renderWithQuery(ui: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const base: MediaSummary = {
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/back.jpg", releaseDate: "2024-05-01", rating: 7.456, genres: ["Action", "Drama"],
};

describe("MediaCard", () => {
  it("renders title, year, one-decimal rating, genres and the w500 backdrop", () => {
    renderWithQuery(<MediaCard media={base} />);
    expect(screen.getByText("Test Movie")).toBeInTheDocument();
    expect(screen.getByText("2024")).toBeInTheDocument();
    expect(screen.getByText("7.5")).toBeInTheDocument();
    expect(screen.getByText("Action")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://image.tmdb.org/t/p/w500/back.jpg");
  });

  it("has an overlay anchor pointing at the movie route for movies, named by the title", () => {
    renderWithQuery(<MediaCard media={base} />);
    // The card's <a> is a sibling overlay, not a wrapper around the whole
    // tree — that's what makes middle-click, Cmd-click, "copy link address"
    // and crawlers work without nesting FavoriteButton's <button> inside it.
    // aria-label carries the accessible name, since the visible title text
    // lives in the footer, outside this anchor.
    expect(screen.getByRole("link", { name: "Test Movie" })).toHaveAttribute("href", "/movies/42");
  });

  it("has an overlay anchor pointing at the series route for tv", () => {
    renderWithQuery(<MediaCard media={{ ...base, mediaType: "tv", id: 7 }} />);
    expect(screen.getByRole("link", { name: "Test Movie" })).toHaveAttribute("href", "/series/7");
  });

  it("renders no favorite overlay when initialIsFavorite is omitted", () => {
    renderWithQuery(<MediaCard media={base} />);
    expect(screen.queryByRole("button", { name: /favorites/ })).not.toBeInTheDocument();
  });

  it("renders the favorite overlay reflecting initialIsFavorite when provided", () => {
    renderWithQuery(<MediaCard media={base} initialIsFavorite />);
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toBeInTheDocument();
  });

  it("keeps the favorite button out of the card's anchor, and clicking it does not navigate", () => {
    renderWithQuery(<MediaCard media={base} initialIsFavorite />);
    const link = screen.getByRole("link", { name: "Test Movie" });
    const button = screen.getByRole("button", { name: "Remove from favorites" });
    // A <button> inside an <a> is invalid HTML and a nested-interactive
    // a11y hazard — the two must be siblings under the Card, not
    // ancestor/descendant.
    expect(link).not.toContainElement(button);
    const handleLinkClick = vi.fn();
    link.addEventListener("click", handleLinkClick);
    fireEvent.click(button);
    // The button is a sibling of the anchor, not a descendant, so the click
    // never bubbles into it — no preventDefault/stopPropagation is needed.
    expect(handleLinkClick).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

```bash
npm test -- --run src/features/media/MediaCard.test.tsx
```
Expected: FAIL — `Unable to find an accessible element with the role "link"` on every test that calls `screen.getByRole("link", ...)` (the two anchor tests and the containment/no-navigate test): the current implementation is a `<div onClick={() => router.push(...)}>` with no `<a>` anywhere in the tree.

- [ ] **Step 3: Rewrite `MediaCard.tsx`**

The wrapper element, the imports and the favorites overlay's click handler change; the new overlay `<Link>` is inserted as its own sibling inside `Card`. Every other className below is copied verbatim from the current file.

The current classNames put the favorites overlay at `z-20` and `Card.Footer` at `z-10`; the `<Image>` itself carries `z-0`. The new overlay anchor cannot reuse `z-10` — that would tie it with `Card.Footer`, and a tie is broken by DOM order, which risks the footer winning the tie and swallowing clicks on the title/year/genre text instead of letting them reach the anchor (in the old tree, those clicks bubbled all the way up to the outer div's `onClick`, so the whole card — footer included — was clickable). The overlay anchor therefore uses `z-[15]`: above both the image and the footer, below the favorites overlay's `z-20` so the heart button still wins clicks in its own corner.

```tsx
"use client";
import React from "react";
import { Card } from "@heroui/react";
import Image from "next/image";
import Link from "next/link";
import { FaStar } from "react-icons/fa6";
import { paths } from "@/app/paths";
import { backdropUrl } from "@/lib/tmdb/images";
import type { MediaSummary } from "@/lib/types";
import FavoriteButton from "@/features/favorites/FavoriteButton";

export function mediaHref(media: Pick<MediaSummary, "mediaType" | "id">) {
  return media.mediaType === "movie"
    ? paths.movieDetails(media.id)
    : paths.seriesDetails(media.id);
}

function MediaCard({ media, initialIsFavorite }: { media: MediaSummary; initialIsFavorite?: boolean }) {
  const src = backdropUrl(media.backdropPath, "w500");

  return (
    // A plain <div>, not a <Link>: the favorites overlay below renders a
    // real <button>, and a <button> inside an <a> is invalid HTML and a
    // nested-interactive a11y hazard. The overlay anchor further down
    // carries all navigation instead.
    <div>
      <Card
        key={`${media.title}`}
        className="group relative h-[300px] cursor-pointer gap-0 overflow-hidden rounded-[14px] p-0 text-foreground shadow-nextui-md"
      >
        {initialIsFavorite !== undefined && (
          <div className="absolute right-2 top-2 z-20">
            <FavoriteButton
              mediaType={media.mediaType}
              tmdbId={media.id}
              title={media.title}
              posterPath={media.posterPath}
              initialIsFavorite={initialIsFavorite}
              size="sm"
            />
          </div>
        )}
        {/*
          The card's real link: an overlay covering the whole Card so any
          click not absorbed by the favorites button (z-20, above this)
          navigates. z-[15] sits above both the image (z-0) and the footer
          (z-10) — plain z-10 would tie with the footer and could swallow
          clicks on the title/genre text depending on DOM order — while
          staying below the favorites overlay's z-20. aria-label carries the
          accessible name, since the visible title text lives in the footer,
          outside this anchor.
        */}
        <Link
          href={mediaHref(media)}
          aria-label={media.title}
          className="absolute inset-0 z-[15]"
        />
        <div className="w-full h-full relative">
          {src && (
            <Image
              fill
              alt={media.title}
              className="z-0 w-full h-full object-cover transition group-hover:scale-110 group-hover:brightness-90 brightness-50"
              src={src}
            />
          )}
        </div>

        <Card.Footer className="absolute bg-black/40 bottom-0 z-10 h-auto w-full overflow-hidden rounded-b-[14px] border-[#27272a] p-3 subpixel-antialiased backdrop-blur-sm backdrop-saturate-150">
          <div className="flex flex-col w-full">
            <div className="flex shrink  flex-row items-center gap-1">
              <h4 className="text-white/90 basis-10/12 truncate inline-block font-medium text-lg">
                {media.title}
              </h4>
              <span className="text-xs text-white/60 basis-2/12 cursor-pointer hover:text-white/90 transition-colors">
                {media.releaseDate.slice(0, 4)}
              </span>
            </div>
            <div className="flex grow gap-2 items-center">
              <div className="flex flex-row items-center justify-center gap-1">
                <FaStar className="text-yellow-500" size="14" />
                <p className="text-xs text-white/60 border-r pr-1 border-white/60">
                  {media.rating.toFixed(1)}
                </p>
                {media.genres.map((genre, index) => (
                  <span
                    key={`${genre}-${index}`}
                    className="text-xs text-white/60 cursor-pointer hover:text-white/90 transition-colors"
                  >{`${genre}`}</span>
                ))}
              </div>
            </div>
          </div>
        </Card.Footer>
      </Card>
    </div>
  );
}

export default MediaCard;
```

The favorites overlay div also drops its old `onClick={(e) => e.stopPropagation()}`. In the previous tree that call stopped a heart click from bubbling up to the outer `<div onClick={() => router.push(...)}>`. That outer handler no longer exists, and the new overlay anchor is a **sibling** of the favorites div inside `Card`, not an **ancestor** of it — event bubbling only walks the ancestor chain (`button` → its wrapping `div` → `Card` → the outer `div`), which never passes through a sibling. So a click on the heart button has no path left by which it could reach the anchor's navigation, and nothing in the new tree relies on `stopPropagation` any more; it is removed rather than kept as dead code.

Note what deliberately did **not** change: the `"use client"` directive stays (dropping it would move the server/client boundary for every caller, which is out of scope for a quality pass), and `mediaHref` is still exported here because `src/components/Billboard.tsx` imports it.

- [ ] **Step 4: Run the test and verify it passes**

```bash
npm test -- --run src/features/media/MediaCard.test.tsx
```
Expected: PASS, 6 tests.

- [ ] **Step 5: Confirm `useRouter` is gone and nothing else broke**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
grep -n "useRouter\|next/navigation" src/features/media/MediaCard.tsx
grep -rn "from \"@/features/media/MediaCard\"" src/
```
Expected: the first prints nothing; the second lists `MediaGrid.tsx`, `Billboard.tsx` and any other importers, all of which use the default export or `mediaHref`, both unchanged.

- [ ] **Step 6: Run the full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
```
Expected: all clean; test count 210 (one net new test).

- [ ] **Step 7: Commit**

```bash
git add src/features/media/MediaCard.tsx src/features/media/MediaCard.test.tsx
git commit -m "$(cat <<'EOF'
feat: give MediaCard a sibling overlay anchor instead of wrapping it in Link

The outer div onClick={router.push} became a plain, non-interactive <div>
containing a new sibling <Link href={mediaHref(media)} aria-label={media.title}
className="absolute inset-0 z-[15]" />, restoring middle-click, Cmd-click,
"copy link address", keyboard activation and crawlability without nesting
FavoriteButton's <button> inside an <a> (invalid HTML, a nested-interactive
a11y hazard). The anchor sits above the image (z-0) and footer (z-10) but
below the favorites overlay (z-20), so the heart button still wins clicks in
its own corner. The favorites overlay's stopPropagation is dropped: it only
ever guarded against the old outer div's onClick, which no longer exists, and
the new anchor is a sibling of the favorites div, not an ancestor, so a heart
click has no path left to reach it. Every className is unchanged.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 6: `lib/recent.ts` — pure recently-viewed storage

All localStorage logic lives here, free of React, so it can be unit-tested directly. Task 7 wires it into components.

**Files:**
- Create: `src/lib/types/recent.ts`, `src/lib/recent.ts`, `src/lib/recent.test.ts`
- Modify: `src/lib/types/index.ts`

**Interfaces:**
- Consumes: `MediaSummary` (`@/lib/types`).
- Produces:
  ```ts
  // @/lib/types
  export interface RecentItem extends MediaSummary { viewedAt: string }
  export const RECENT_KEY = "ww:recent:v1";
  export const RECENT_MAX = 12;
  export const RECENT_DISPLAY = 4;
  // @/lib/recent
  export function pickSummary(media: MediaSummary): MediaSummary;
  export function mergeRecent(existing: RecentItem[], entry: RecentItem): RecentItem[];
  export function readRecent(): RecentItem[];
  export function recordRecent(media: MediaSummary, viewedAt?: string): void;
  ```

- [ ] **Step 1: Write the failing test**

Create `src/lib/recent.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mergeRecent, pickSummary, readRecent, recordRecent } from "@/lib/recent";
import { RECENT_KEY, RECENT_MAX, type MediaSummary, type RecentItem } from "@/lib/types";

const media = (over: Partial<MediaSummary> = {}): MediaSummary => ({
  mediaType: "movie",
  id: 42,
  title: "Test Movie",
  overview: "An overview.",
  posterPath: "/p.jpg",
  backdropPath: "/b.jpg",
  releaseDate: "2024-05-01",
  rating: 7.5,
  genres: ["Action"],
  ...over,
});

const item = (over: Partial<RecentItem> = {}): RecentItem => ({
  ...media(),
  viewedAt: "2026-09-12T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pickSummary", () => {
  it("keeps exactly the nine MediaSummary fields and drops everything else", () => {
    const fat = { ...media(), runtime: 148, tagline: "extra", homepage: "https://x" };
    expect(Object.keys(pickSummary(fat as MediaSummary)).sort()).toEqual([
      "backdropPath", "genres", "id", "mediaType", "overview",
      "posterPath", "rating", "releaseDate", "title",
    ]);
  });
});

describe("mergeRecent", () => {
  it("puts a new entry first", () => {
    const older = item({ id: 1, viewedAt: "2026-09-11T00:00:00.000Z" });
    const result = mergeRecent([older], item({ id: 2 }));
    expect(result.map((r) => r.id)).toEqual([2, 1]);
  });

  it("dedupes by mediaType:id, moving the repeat to the front with the new timestamp", () => {
    const existing = [item({ id: 1 }), item({ id: 2 }), item({ id: 3 })];
    const result = mergeRecent(existing, item({ id: 3, viewedAt: "2026-09-13T00:00:00.000Z" }));
    expect(result.map((r) => r.id)).toEqual([3, 1, 2]);
    expect(result[0].viewedAt).toBe("2026-09-13T00:00:00.000Z");
    expect(result).toHaveLength(3);
  });

  it("treats the same id on different media types as different entries", () => {
    const result = mergeRecent([item({ mediaType: "movie", id: 5 })], item({ mediaType: "tv", id: 5 }));
    expect(result).toHaveLength(2);
  });

  it("caps the list at RECENT_MAX, dropping the oldest", () => {
    const existing = Array.from({ length: RECENT_MAX }, (_, i) => item({ id: i + 1 }));
    const result = mergeRecent(existing, item({ id: 999 }));
    expect(result).toHaveLength(RECENT_MAX);
    expect(result[0].id).toBe(999);
    expect(result.map((r) => r.id)).not.toContain(RECENT_MAX);
  });

  it("does not mutate the array it was given", () => {
    const existing = [item({ id: 1 })];
    mergeRecent(existing, item({ id: 2 }));
    expect(existing).toHaveLength(1);
  });
});

describe("readRecent", () => {
  it("returns an empty array when nothing is stored", () => {
    expect(readRecent()).toEqual([]);
  });

  it("returns the stored items", () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([item({ id: 7 })]));
    expect(readRecent().map((r) => r.id)).toEqual([7]);
  });

  it("returns an empty array for corrupt JSON", () => {
    window.localStorage.setItem(RECENT_KEY, "{not json");
    expect(readRecent()).toEqual([]);
  });

  it("returns an empty array when the stored value is not an array", () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify({ id: 1 }));
    expect(readRecent()).toEqual([]);
  });

  it("drops entries that are not shaped like a RecentItem", () => {
    window.localStorage.setItem(
      RECENT_KEY,
      JSON.stringify([item({ id: 1 }), { id: "nope" }, null, { ...item({ id: 2 }), genres: "Action" }]),
    );
    expect(readRecent().map((r) => r.id)).toEqual([1]);
  });

  it("returns an empty array when localStorage itself throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(readRecent()).toEqual([]);
  });
});

describe("recordRecent", () => {
  it("writes a capped, deduped, newest-first list under RECENT_KEY", () => {
    recordRecent(media({ id: 1 }), "2026-09-11T00:00:00.000Z");
    recordRecent(media({ id: 2 }), "2026-09-12T00:00:00.000Z");
    recordRecent(media({ id: 1 }), "2026-09-13T00:00:00.000Z");

    const stored = JSON.parse(window.localStorage.getItem(RECENT_KEY)!) as RecentItem[];
    expect(stored.map((r) => r.id)).toEqual([1, 2]);
    expect(stored[0].viewedAt).toBe("2026-09-13T00:00:00.000Z");
  });

  it("stamps viewedAt with the current time when none is given", () => {
    recordRecent(media());
    const stored = JSON.parse(window.localStorage.getItem(RECENT_KEY)!) as RecentItem[];
    expect(Number.isNaN(Date.parse(stored[0].viewedAt))).toBe(false);
  });

  it("stores only the MediaSummary fields plus viewedAt", () => {
    recordRecent({ ...media(), runtime: 148 } as MediaSummary);
    const stored = JSON.parse(window.localStorage.getItem(RECENT_KEY)!) as RecentItem[];
    expect(stored[0]).not.toHaveProperty("runtime");
    expect(stored[0]).toHaveProperty("viewedAt");
  });

  it("swallows a quota or security error instead of throwing", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => recordRecent(media())).not.toThrow();
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

```bash
npm test -- --run src/lib/recent.test.ts
```
Expected: FAIL — `Failed to resolve import "@/lib/recent"`.

- [ ] **Step 3: Write the types**

Create `src/lib/types/recent.ts`:

```ts
import type { MediaSummary } from "./common";

/** A detail page the visitor opened, as stored in localStorage. */
export interface RecentItem extends MediaSummary {
  /** ISO-8601 timestamp of the visit. */
  viewedAt: string;
}

/**
 * localStorage key. Versioned so a future shape change can ship a new key and
 * ignore the old data rather than having to migrate it.
 */
export const RECENT_KEY = "ww:recent:v1";

/** How many entries are kept in storage. */
export const RECENT_MAX = 12;

/**
 * How many are rendered in the home page's row. One row at the grid's `lg`
 * breakpoint (`lg:grid-cols-4`), matching every sibling row on that page;
 * the rest of the 12 stay in storage for a future "see all" surface.
 */
export const RECENT_DISPLAY = 4;
```

Append one line to the end of `src/lib/types/index.ts`:

```ts
export * from "./recent";
```

- [ ] **Step 4: Write `src/lib/recent.ts`**

```ts
import { RECENT_KEY, RECENT_MAX, type MediaSummary, type RecentItem } from "@/lib/types";

/**
 * Recently-viewed storage. Deliberately free of React so every rule — the
 * dedupe key, the cap, the newest-first order, the corrupt-data handling —
 * is unit-testable on its own. `RecentlyViewed` and `RecordRecentlyViewed`
 * are thin wrappers over these four functions.
 *
 * Every localStorage access is wrapped: the API throws outright in a Safari
 * private window and in any browser configured to block site data, and a
 * write can throw QuotaExceededError. A "recently viewed" row is a
 * convenience, so every failure degrades to "no history", never to an error.
 */

function storageKey(media: Pick<MediaSummary, "mediaType" | "id">): string {
  return `${media.mediaType}:${media.id}`;
}

/**
 * Whitelists the nine MediaSummary fields. Detail pages hold a MovieDetails /
 * TvShowDetails, which carry a lot more; storing those would bloat the key
 * and pin a shape this module does not own.
 */
export function pickSummary(media: MediaSummary): MediaSummary {
  return {
    mediaType: media.mediaType,
    id: media.id,
    title: media.title,
    overview: media.overview,
    posterPath: media.posterPath,
    backdropPath: media.backdropPath,
    releaseDate: media.releaseDate,
    rating: media.rating,
    genres: media.genres,
  };
}

/** Newest first, deduped by `mediaType:id`, capped at RECENT_MAX. Pure. */
export function mergeRecent(existing: RecentItem[], entry: RecentItem): RecentItem[] {
  const key = storageKey(entry);
  return [entry, ...existing.filter((item) => storageKey(item) !== key)].slice(0, RECENT_MAX);
}

function isRecentItem(value: unknown): value is RecentItem {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    (v.mediaType === "movie" || v.mediaType === "tv") &&
    typeof v.id === "number" &&
    typeof v.title === "string" &&
    typeof v.overview === "string" &&
    (typeof v.posterPath === "string" || v.posterPath === null) &&
    (typeof v.backdropPath === "string" || v.backdropPath === null) &&
    typeof v.releaseDate === "string" &&
    typeof v.rating === "number" &&
    Array.isArray(v.genres) &&
    typeof v.viewedAt === "string"
  );
}

/** Every stored entry, newest first. `[]` on any failure or corrupt data. */
export function readRecent(): RecentItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Filter rather than reject wholesale: one bad entry written by an older
    // build should not wipe the rest of the visitor's history.
    return parsed.filter(isRecentItem);
  } catch {
    return [];
  }
}

/** Records a visit. Silently does nothing if storage is unavailable. */
export function recordRecent(media: MediaSummary, viewedAt?: string): void {
  if (typeof window === "undefined") return;
  const entry: RecentItem = {
    ...pickSummary(media),
    viewedAt: viewedAt ?? new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(mergeRecent(readRecent(), entry)));
  } catch {
    // Quota exceeded, or site data blocked. Nothing to recover.
  }
}
```

- [ ] **Step 5: Run the test and verify it passes**

```bash
npm test -- --run src/lib/recent.test.ts
```
Expected: PASS, 15 tests.

- [ ] **Step 6: Run the full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
```
Expected: all clean; test count 225.

- [ ] **Step 7: Commit**

```bash
git add src/lib/recent.ts src/lib/recent.test.ts src/lib/types/recent.ts src/lib/types/index.ts
git commit -m "$(cat <<'EOF'
feat: add pure recently-viewed storage helpers

lib/recent.ts holds every localStorage rule (key ww:recent:v1, max 12,
dedupe by mediaType:id, newest first, corrupt-entry filtering, try/catch
around every access) with no React, so all of it is unit-tested directly.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 7: `RecentlyViewed` and `RecordRecentlyViewed`

**Files:**
- Create: `src/hooks/useIsHydrated.ts`, `src/features/media/RecentlyViewed.tsx`, `src/features/media/RecentlyViewed.test.tsx`, `src/features/media/RecordRecentlyViewed.tsx`, `src/features/media/RecordRecentlyViewed.test.tsx`
- Modify: `src/hooks/useCurrentUser.ts`, `src/app/page.tsx`, `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`

**Interfaces:**
- Consumes: `readRecent`, `recordRecent` (`@/lib/recent`), `RECENT_DISPLAY`, `MediaSummary` (`@/lib/types`), `MediaCard` (`@/features/media/MediaCard`), `Heading` (`@/components/Heading`).
- Produces:
  ```ts
  // @/hooks/useIsHydrated
  export function useIsHydrated(): boolean;
  // @/features/media/RecentlyViewed  (default export, no props)
  // @/features/media/RecordRecentlyViewed  (default export, { media: MediaSummary }, renders null)
  ```

- [ ] **Step 1: Extract the hydration hook**

`useCurrentUser.ts` already contains exactly the hook `RecentlyViewed` needs, but it is private to that file. Move it to its own module rather than duplicating it.

Create `src/hooks/useIsHydrated.ts`:

```ts
import { useSyncExternalStore } from "react";

const subscribeToNothing = () => () => {};

/**
 * False during SSR and on the first client render, true afterwards. React reads
 * `getServerSnapshot` for both the prerender and the hydrating render, so the
 * two can never disagree — which is what keeps a client-only value (a session,
 * a localStorage read) from causing a React #418 hydration mismatch.
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}
```

In `src/hooks/useCurrentUser.ts`, delete the `const subscribeToNothing = ...` line, the `useIsHydrated` function and its docblock, drop `useSyncExternalStore` from the `react` import (delete the whole `import { useSyncExternalStore } from "react";` line), and add:

```ts
import { useIsHydrated } from "@/hooks/useIsHydrated";
```

Everything else in that file, including the `const isHydrated = useIsHydrated();` call, is unchanged.

- [ ] **Step 2: Write the failing component tests**

Create `src/features/media/RecordRecentlyViewed.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import RecordRecentlyViewed from "@/features/media/RecordRecentlyViewed";
import { readRecent } from "@/lib/recent";
import type { MediaSummary } from "@/lib/types";

const media = (over: Partial<MediaSummary> = {}): MediaSummary => ({
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/b.jpg", releaseDate: "2024-05-01", rating: 7.5, genres: ["Action"], ...over,
});

describe("RecordRecentlyViewed", () => {
  it("renders nothing", () => {
    window.localStorage.clear();
    const { container } = render(<RecordRecentlyViewed media={media()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("records the media on mount", () => {
    window.localStorage.clear();
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent().map((r) => r.id)).toEqual([7]);
  });

  it("does not re-record on a re-render with the same media", () => {
    window.localStorage.clear();
    const { rerender } = render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    const first = readRecent()[0].viewedAt;
    // A new object with identical identity fields must not restart the effect.
    rerender(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent()).toHaveLength(1);
    expect(readRecent()[0].viewedAt).toBe(first);
  });

  it("never throws when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => render(<RecordRecentlyViewed media={media()} />)).not.toThrow();
    vi.restoreAllMocks();
  });
});
```

Create `src/features/media/RecentlyViewed.test.tsx`:

```tsx
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RecentlyViewed from "@/features/media/RecentlyViewed";
import { RECENT_KEY, type RecentItem } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

function renderWithQuery(ui: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

const item = (over: Partial<RecentItem> = {}): RecentItem => ({
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/b.jpg", releaseDate: "2024-05-01", rating: 7.5, genres: ["Action"],
  viewedAt: "2026-09-12T00:00:00.000Z", ...over,
});

function seed(items: RecentItem[]) {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify(items));
}

describe("RecentlyViewed", () => {
  it("renders nothing when nothing has been viewed", () => {
    window.localStorage.clear();
    const { container } = renderWithQuery(<RecentlyViewed />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the stored value is corrupt", () => {
    window.localStorage.setItem(RECENT_KEY, "{not json");
    const { container } = renderWithQuery(<RecentlyViewed />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a titled row of cards for the stored items", () => {
    seed([item({ id: 1, title: "First" }), item({ id: 2, title: "Second" })]);
    renderWithQuery(<RecentlyViewed />);
    expect(screen.getByRole("heading", { name: "Recently Viewed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /First/ })).toHaveAttribute("href", "/movies/1");
    expect(screen.getByText("Second")).toBeInTheDocument();
  });

  it("links a tv entry at the series route", () => {
    seed([item({ mediaType: "tv", id: 9, title: "A Show" })]);
    renderWithQuery(<RecentlyViewed />);
    expect(screen.getByRole("link", { name: /A Show/ })).toHaveAttribute("href", "/series/9");
  });

  it("shows at most RECENT_DISPLAY cards even though more are stored", () => {
    seed(Array.from({ length: 12 }, (_, i) => item({ id: i + 1, title: `Title ${i + 1}` })));
    renderWithQuery(<RecentlyViewed />);
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.getByText("Title 1")).toBeInTheDocument();
    expect(screen.queryByText("Title 5")).not.toBeInTheDocument();
  });

  it("renders no favorite overlay", () => {
    seed([item()]);
    renderWithQuery(<RecentlyViewed />);
    expect(screen.queryByRole("button", { name: /favorites/ })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the tests and verify they fail**

```bash
npm test -- --run src/features/media/RecentlyViewed.test.tsx src/features/media/RecordRecentlyViewed.test.tsx
```
Expected: FAIL — both modules unresolved.

- [ ] **Step 4: Write `RecordRecentlyViewed.tsx`**

```tsx
"use client";
import React, { useEffect, useRef } from "react";
import { recordRecent } from "@/lib/recent";
import type { MediaSummary } from "@/lib/types";

/**
 * Mounted as the first child of each detail view. Renders nothing; its only
 * job is the localStorage write, which has to happen on the client.
 *
 * The effect keys off `mediaType:id` rather than the `media` object: props
 * from a Server Component are a fresh object on every server render, so an
 * object dependency would re-record on re-renders that are not actually a new
 * page view. A ref carries the current object into the effect so the
 * dependency stays a primitive without lying to the exhaustive-deps rule.
 */
function RecordRecentlyViewed({ media }: { media: MediaSummary }) {
  const latest = useRef(media);
  latest.current = media;

  const key = `${media.mediaType}:${media.id}`;

  useEffect(() => {
    recordRecent(latest.current);
  }, [key]);

  return null;
}

export default RecordRecentlyViewed;
```

- [ ] **Step 5: Write `RecentlyViewed.tsx`**

The markup mirrors `MediaGrid`'s (`flex gap-4 flex-col` wrapper, `Heading as="h2"`, the same grid classes) without reusing it — `MediaGrid` is an async Server Component that fetches, and this row's data is client-only.

```tsx
"use client";
import React, { useEffect, useState } from "react";
import Heading from "@/components/Heading";
import MediaCard from "@/features/media/MediaCard";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { readRecent } from "@/lib/recent";
import { RECENT_DISPLAY, type RecentItem } from "@/lib/types";

/**
 * Home-page row of the detail pages this browser has opened.
 *
 * Renders nothing until hydrated and nothing when empty, which is what keeps
 * the pixel baseline for a fresh browser context (the visual harness always
 * runs in one) byte-identical to before this row existed.
 */
function RecentlyViewed() {
  const isHydrated = useIsHydrated();
  const [items, setItems] = useState<RecentItem[]>([]);

  useEffect(() => {
    setItems(readRecent());
  }, []);

  if (!isHydrated || items.length === 0) return null;

  return (
    <div className="flex gap-4 flex-col">
      <div className="flex justify-between items-center">
        <Heading as="h2">Recently Viewed</Heading>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 ">
        {items.slice(0, RECENT_DISPLAY).map((media) => (
          <MediaCard media={media} key={`${media.mediaType}-${media.id}`} />
        ))}
      </div>
    </div>
  );
}

export default RecentlyViewed;
```

- [ ] **Step 6: Run the tests and verify they pass**

```bash
npm test -- --run src/features/media/RecentlyViewed.test.tsx src/features/media/RecordRecentlyViewed.test.tsx
```
Expected: PASS, 10 tests. If the `getByRole("heading", { name: "Recently Viewed" })` assertion fails, check `src/components/Heading.tsx` — it only implements `as="h2"`, which is what this uses; any other value renders an empty element.

- [ ] **Step 7: Mount `RecentlyViewed` on the home page**

In `src/app/page.tsx`, add the import:

```tsx
import RecentlyViewed from "@/features/media/RecentlyViewed";
```

and insert this as the **first child** of `<Container className="flex flex-col gap-12">`, on the line directly above `{movieRows.map((row) => (`:

```tsx
        <RecentlyViewed />

```

Merge note for the record: sub-project A inserts its "Trending This Week" `MediaGrid` as the first child of this same `Container`. Per the shared brief the trending row goes first and `<RecentlyViewed />` second; the merge agent places them in that order.

- [ ] **Step 8: Mount `RecordRecentlyViewed` in both detail views**

In `src/features/movies/MovieDetailsView.tsx`, add the import:

```tsx
import RecordRecentlyViewed from "@/features/media/RecordRecentlyViewed";
```

and insert one line as the first child of the outer div — directly below `    <div className="flex flex-col gap-8 ">` and above `      <div className="relative">`:

```tsx
      <RecordRecentlyViewed media={movie} />
```

In `src/features/series/SeriesDetailsView.tsx`, add the same import and insert, in the same position, with `show`:

```tsx
      <RecordRecentlyViewed media={show} />
```

`MovieDetails` and `TvShowDetails` both extend `MediaSummary` (the same reason `<Billboard media={movie} />` type-checks today), and `pickSummary` inside `recordRecent` strips the extra fields before anything is written.

- [ ] **Step 9: Run the full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```
Expected: all clean; test count 235.

- [ ] **Step 10: Check it end to end in a browser**

```bash
PORT=3105 npm run start &
sleep 7
node -e '
const { chromium } = require("./scripts/visual/node_modules/playwright");
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext()).newPage();
  await p.goto("http://localhost:3105/", { waitUntil: "networkidle" });
  console.log("home before any visit, Recently Viewed present:",
    await p.getByRole("heading", { name: "Recently Viewed" }).count());
  await p.goto("http://localhost:3105/movies/969681", { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  await p.goto("http://localhost:3105/", { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  console.log("home after visiting a movie, Recently Viewed present:",
    await p.getByRole("heading", { name: "Recently Viewed" }).count());
  console.log("stored:", await p.evaluate(() => localStorage.getItem("ww:recent:v1")));
  await b.close();
})();
'
kill $(lsof -ti:3105)
```
Expected: `0` before, `1` after, and the stored JSON holds one entry for movie 969681. A fresh context must show the row absent — that is what protects the pixel baseline.

- [ ] **Step 11: Commit**

```bash
git add src/hooks src/features/media/RecentlyViewed.tsx src/features/media/RecentlyViewed.test.tsx \
  src/features/media/RecordRecentlyViewed.tsx src/features/media/RecordRecentlyViewed.test.tsx \
  src/app/page.tsx src/features/movies/MovieDetailsView.tsx src/features/series/SeriesDetailsView.tsx
git commit -m "$(cat <<'EOF'
feat: add a Recently Viewed row backed by localStorage

RecordRecentlyViewed (renders null) writes on mount in both detail views;
RecentlyViewed reads the list into a MediaGrid-styled home row. The row
renders nothing until hydrated and nothing when empty, so a fresh browser
context — which is what the pixel harness uses — is unchanged.

useIsHydrated moves out of useCurrentUser.ts into its own module so both
consumers share one implementation.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 8: `ShareButton`

**HeroUI check (done at plan time, re-verify before writing):** `mcp__heroui-react__get_component_docs(["Toast"])` confirms HeroUI v3 **does** ship `Toast`, with an imperative `toast(...)` / `toast.success(...)` / `toast.danger(...)` API exported from `@heroui/react`. It requires a `<Toast.Provider />` mounted once at the app root; with none mounted the queue simply has no renderer. Spec §3.5 says to use a HeroUI toast "or a 2 s inline 'Link copied' label **if HeroUI v3 has no toast**" — it has one, so this plan takes the toast branch and adds the provider.

**Files:**
- Create: `src/features/common/ShareButton.tsx`, `src/features/common/ShareButton.test.tsx`
- Modify: `src/providers/providers.tsx`, `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`

**Interfaces:**
- Consumes: `toast`, `Toast` (`@heroui/react`), `cn` (`@/lib/utils`).
- Produces: `export default function ShareButton({ title }: { title: string })` — a client component rendering `<button type="button" aria-label="Share">`.

- [ ] **Step 1: Write the failing test**

Create `src/features/common/ShareButton.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const toastSuccess = vi.fn();
const toastDanger = vi.fn();
vi.mock("@heroui/react", () => ({
  toast: { success: toastSuccess, danger: toastDanger },
}));

import ShareButton from "@/features/common/ShareButton";

const HREF = "http://localhost:3000/movies/42";

function setNavigator(props: Record<string, unknown>) {
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(window.navigator, key, {
      value,
      configurable: true,
      writable: true,
    });
  }
}

beforeEach(() => {
  Object.defineProperty(window, "location", {
    value: new URL(HREF),
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  // @ts-expect-error - removing the stub between tests
  delete window.navigator.share;
});

describe("ShareButton", () => {
  it("renders an icon button labelled Share", () => {
    setNavigator({ clipboard: { writeText: vi.fn() } });
    render(<ShareButton title="Test Movie" />);
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
  });

  it("uses navigator.share with the page title and URL when it exists", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: "Test Movie", url: HREF }));
    expect(writeText).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("falls back to the clipboard and confirms with a toast when share is unavailable", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(HREF));
    expect(toastSuccess).toHaveBeenCalledWith("Link copied");
  });

  it("stays silent when the visitor dismisses the native share sheet", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("cancelled", "AbortError"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(share).toHaveBeenCalled());
    // An AbortError is the visitor closing the sheet, not a failure: it must
    // not silently copy to the clipboard behind their back.
    expect(writeText).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastDanger).not.toHaveBeenCalled();
  });

  it("falls back to the clipboard when share fails for any other reason", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("no permission", "NotAllowedError"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(HREF));
    expect(toastSuccess).toHaveBeenCalledWith("Link copied");
  });

  it("warns and shows a danger toast, without throwing, when the clipboard is blocked", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setNavigator({ clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(toastDanger).toHaveBeenCalledWith("Could not copy the link"));
    expect(warn).toHaveBeenCalled();
  });

  it("shows a danger toast when the browser has no clipboard API at all", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setNavigator({ clipboard: undefined });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(toastDanger).toHaveBeenCalledWith("Could not copy the link"));
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

```bash
npm test -- --run src/features/common/ShareButton.test.tsx
```
Expected: FAIL — `Failed to resolve import "@/features/common/ShareButton"`.

- [ ] **Step 3: Write `ShareButton.tsx`**

The button's classes mirror `FavoriteButton`'s `size="md"` chrome (`size-11 text-xl`, same round translucent background) so the two sit side by side as one visual pair.

```tsx
"use client";
import React from "react";
import { FaShareNodes } from "react-icons/fa6";
import { toast } from "@heroui/react";
import { cn } from "@/lib/utils";

/**
 * Shares the current page. Uses the Web Share API where it exists (every
 * mobile browser, Safari on macOS) and falls back to copying the URL to the
 * clipboard everywhere else.
 *
 * The URL is read from window.location at click time rather than taken as a
 * prop: the component is mounted inside a Server Component that has no notion
 * of the deployment's public origin, and NEXT_PUBLIC_SITE_URL is only
 * guaranteed to be set in production.
 */
function ShareButton({ title }: { title: string }) {
  const handleShare = async () => {
    const url = window.location.href;

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e: unknown) {
        // AbortError is the visitor closing the share sheet. That is a
        // decision, not a failure — do not quietly copy instead.
        if (e instanceof DOMException && e.name === "AbortError") return;
        // Anything else (no user gesture, no permission) falls through to the
        // clipboard path below.
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch (e: unknown) {
      console.warn("could not copy the share link", e);
      toast.danger("Could not copy the link");
    }
  };

  return (
    <button
      type="button"
      aria-label="Share"
      onClick={handleShare}
      className={cn(
        "flex items-center justify-center rounded-full bg-black/50 text-white transition hover:bg-black/70",
        "size-11 text-xl",
      )}
    >
      <FaShareNodes />
    </button>
  );
}

export default ShareButton;
```

- [ ] **Step 4: Run the test and verify it passes**

```bash
npm test -- --run src/features/common/ShareButton.test.tsx
```
Expected: PASS, 7 tests. If `FaShareNodes` is not exported by the installed `react-icons/fa6`, check with `node -e 'console.log(Object.keys(require("react-icons/fa6")).filter(k=>/Share/.test(k)))'` and use whichever share glyph it lists.

- [ ] **Step 5: Mount `<Toast.Provider />`**

Re-check the API first: `mcp__heroui-react__get_component_docs(["Toast"])`. Then, in `src/providers/providers.tsx`, add to the `@heroui/react` imports (the file has none today, so add the line):

```tsx
import { Toast } from "@heroui/react";
```

and insert `<Toast.Provider />` as the first child inside `<AriaRouterProvider>`:

```tsx
          <AriaRouterProvider>
            <Toast.Provider />
            {children}
          </AriaRouterProvider>
```

`<Toast.Provider />` renders an empty landmark region when the queue is empty, so it adds no visible pixels — Task 9 confirms that against the baseline.

- [ ] **Step 6: Mount `ShareButton` in both detail views**

In `src/features/movies/MovieDetailsView.tsx`, add the import:

```tsx
import ShareButton from "@/features/common/ShareButton";
```

and insert one line directly **after** the closing `/>` of the `<DetailFavoriteButton … />` element, still inside `<div className="relative">`:

```tsx
        <ShareButton title={movie.title} />
```

Then change `DetailFavoriteButton`'s absolute-position wrapper so the two buttons read as one row. In `src/features/favorites/DetailFavoriteButton.tsx` the wrapper is `absolute right-4 top-4 z-20 md:right-8 md:top-8` — **do not edit that file** (it is shared chrome and out of D's ownership). Instead give `ShareButton`'s call site its own absolutely-positioned wrapper offset by exactly one button width plus the gap, so the pair sits in a row without restructuring the hero:

```tsx
        <div className="absolute right-[4.25rem] top-4 z-20 md:right-[5.25rem] md:top-8">
          <ShareButton title={movie.title} />
        </div>
```

Use that wrapper form (not the bare `<ShareButton />` line above it) — the bare line is shown only so the insertion point is unambiguous. `size-11` is `2.75rem`; `right-4` is `1rem` and `md:right-8` is `2rem`, so `1 + 2.75 + 0.5 = 4.25rem` and `2 + 2.75 + 0.5 = 5.25rem` leave a `0.5rem` gap.

Make the identical insert in `src/features/series/SeriesDetailsView.tsx`, with `show.title`:

```tsx
        <div className="absolute right-[4.25rem] top-4 z-20 md:right-[5.25rem] md:top-8">
          <ShareButton title={show.title} />
        </div>
```

- [ ] **Step 7: Verify in a browser**

```bash
npm run build
PORT=3105 npm run start &
sleep 7
node -e '
const { chromium } = require("./scripts/visual/node_modules/playwright");
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const p = await c.newPage();
  await p.goto("http://localhost:3105/movies/969681", { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  const share = p.getByRole("button", { name: "Share" });
  console.log("share buttons:", await share.count());
  const heartBox = await p.getByRole("button", { name: "Add to favorites" }).first().boundingBox();
  const shareBox = await share.first().boundingBox();
  console.log("heart:", heartBox, "share:", shareBox);
  await share.first().click();
  await p.waitForTimeout(800);
  console.log("clipboard:", await p.evaluate(() => navigator.clipboard.readText()));
  await b.close();
})();
'
kill $(lsof -ti:3105)
```
Expected: one share button; its bounding box sits immediately left of the heart at the same `y`; the clipboard holds `http://localhost:3105/movies/969681`.

- [ ] **Step 8: Run the full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```
Expected: all clean; test count 242.

- [ ] **Step 9: Commit**

```bash
git add src/features/common/ShareButton.tsx src/features/common/ShareButton.test.tsx \
  src/providers/providers.tsx src/features/movies/MovieDetailsView.tsx \
  src/features/series/SeriesDetailsView.tsx
git commit -m "$(cat <<'EOF'
feat: add a ShareButton to both detail heroes

navigator.share where available, navigator.clipboard.writeText plus a HeroUI
toast everywhere else. HeroUI v3 does ship Toast (verified via the heroui-react
MCP), so the spec's inline-label fallback was not needed; <Toast.Provider /> is
mounted once in providers.tsx.

A dismissed native share sheet (AbortError) is treated as a decision, not a
failure, and does not silently copy to the clipboard.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 9: Visual and behavior harness

Sub-project D owns behavior check numbers **33–37** (A: 21–24, B: 25–28, C: 29–32). D adds **no new pixel slugs** — it ships no new page — but two of its changes touch existing baselines, and one touches the manifest of every page.

**Files:**
- Modify: `scripts/visual/behavior.mjs`, `scripts/visual/README.md`, `scripts/visual/baseline/*`

**Interfaces:**
- Consumes: the existing `test(name, viewport, fn)` helper in `behavior.mjs`.
- Produces: checks 33–37 appended before the `await browser.close();` line.

- [ ] **Step 1: Append checks 33–37**

In `scripts/visual/behavior.mjs`, insert the following directly **above** the `await browser.close();` line (after check 20, or after whichever check currently ends the file).

```js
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
```

- [ ] **Step 2: Run the behavior suite**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
npm run build
PORT=3105 npm run start &
sleep 7
node scripts/visual/behavior.mjs http://localhost:3105
```
Expected: `25/25 behaviour tests passed` (20 existing + 5 new). Note the README's warning: `npm run visual:behavior -- <url>` only forwards the argument to `spa-nav.mjs`, so call `behavior.mjs` directly against a non-default port.

Checks 1–20 must still pass. If **17** (`navbar search box navigates to /search…`) or **18** (`People tab…`) now reports a different card count, that is expected — its locator counts `a[href^="/movies/"], a[href^="/series/"], …, h4.truncate`, and a `MediaCard` now matches both an anchor selector and the `h4` one. Both checks assert `>= 1`, so the count changing is not a failure; do not "fix" them.

- [ ] **Step 3: Run the SPA-navigation suite**

```bash
node scripts/visual/spa-nav.mjs http://localhost:3105
```
Expected: `5/5 client-side navigation checks passed`. `next/link` navigates client-side, so making `MediaCard` an anchor cannot regress these.

- [ ] **Step 4: Shoot and diff the pixel baseline**

```bash
npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3105
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
cat scripts/visual/out/report/report.md
```

**Read every `*.diff.png` in `scripts/visual/out/report/` before re-baselining anything.** Three categories of change are expected from this sub-project, and nothing else is:

1. **`movies-969681`, `series-51025`, `movies-634649`** — the new `ShareButton` appears immediately left of the favorites heart in the billboard's top-right corner. This is D's own intentional change; re-baseline after confirming the diff is confined to that corner.
2. **Manifest `linkCount` on every page that renders cards** — `shoot.mjs` records `linkCount: page.locator('a[href]').count()`, and every `MediaCard` now contains a sibling overlay anchor, so this number rises on `home`, both genre pages, every `?list=` page, `search-matrix` and both detail pages. This shows under "Manifest differences", **not** as a pixel diff. It is the intended effect of Task 5.
3. **Live TMDB ranking drift** on `home`, `movies-popular`, `movies-top_rated`, `series-popular`, `movies-genre-28`, `series-genre-18` and `search-matrix` — different posters/titles/ratings in the grid, per the README's existing "Live data drift" rule.

Anything else — a layout shift, a spacing change, card chrome moving, a `Recently Viewed` row appearing in a shot — is a regression. In particular, **`home` must not show a "Recently Viewed" row**: `shoot.mjs` creates a fresh browser context per page, so localStorage is empty and the row renders nothing. If it appears, `RecentlyViewed`'s empty-state guard is broken.

Re-baseline each confirmed slug with the `cp` + manifest-splice recipe in `scripts/visual/README.md`, then re-run `visual:diff` once and confirm the report is clean.

```bash
kill $(lsof -ti:3105)
```

- [ ] **Step 5: Update `scripts/visual/README.md`**

In the "Running" section, update the behavior-check sentence: change `This runs behavior.mjs (20 interaction checks: …` to `25 interaction checks` and append to the parenthesised list, before the closing `)`:

```
, HTTP 404 status on /movies/0, /series/0, /people/0, an unknown ?list=, an
unknown movie and series genre id, and an unknown season/episode, HTTP 200 on
the matching valid pages, a MediaCard anchor's href matching the page it
opens, the share button copying the page URL to the clipboard (in a context
granted clipboard-read/clipboard-write), and the Recently Viewed row being
absent in a fresh context and present after one detail-page visit
```

Append to the "Re-baselining" log, after the last dated entry:

```
2026-09-12 — Quality and polish (sub-project D): movies-969681, series-51025 and
movies-634649 re-baselined for the new ShareButton, which sits immediately left of
the favorites heart in the billboard's top-right corner. No new slugs: D ships no
new page.

Expect a manifest-only `linkCount` rise on every page that renders cards (home,
both genre pages, every ?list= page, search-matrix, both detail pages). MediaCard
is now a real `<a href>` rather than a `<div onClick={router.push}>`, so
`a[href]` counts more elements on those pages. This is intentional and shows under
"Manifest differences", not as a pixel diff.

`home` must NOT show a "Recently Viewed" row in any screenshot: shoot.mjs uses a
fresh browser context per page, localStorage is empty, and RecentlyViewed renders
nothing when empty and nothing before hydration. A row appearing in a shot is a
regression in that guard, not drift.
```

Add a note under the `shoot.mjs` discovery description near the top of the file, after the paragraph about the fixed detail ids:

```
As of sub-project D, `MediaCard` renders a real `<a href>`, so `shoot.mjs`'s
`discoverDetailHref` now resolves a detail page through its preferred
`a[href^="/movies/"]` path rather than the `h4.truncate` click-through fallback.
The fallback is kept for the case where a list page returns no cards at all.
```

- [ ] **Step 6: Re-run everything once more**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
PORT=3105 npm run start &
sleep 7
node scripts/visual/behavior.mjs http://localhost:3105
node scripts/visual/spa-nav.mjs http://localhost:3105
npm run visual:shoot -- scripts/visual/out/candidate2 http://localhost:3105
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate2 scripts/visual/out/report2
cat scripts/visual/out/report2/report.md
kill $(lsof -ti:3105)
```
Expected: `25/25` behavior, `5/5` spa-nav, and the pixel report showing only live-ranking drift (if any) plus the documented `linkCount` manifest differences.

- [ ] **Step 7: Verify no API key leaked into the client bundle**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
set -a; . ./.env; set +a
grep -rl "$TMDB_API_KEY" .next/static && echo "LEAK" || echo "no key in client chunks"
```
Expected: `no key in client chunks`.

- [ ] **Step 8: Commit**

```bash
git add scripts/visual/behavior.mjs scripts/visual/README.md scripts/visual/baseline
git commit -m "$(cat <<'EOF'
test: add behavior checks 33-37 and re-baseline for the ShareButton

33/34 assert the HTTP status from page.goto's response on the eight 404 cases
(including an unknown season, an unknown episode and an unknown series genre)
and the matching valid pages — a direct regression guard for the streamed-200
bug. 35 asserts a MediaCard's overlay anchor has an href matching the page it
opens and an aria-label matching its own visible title.
36 runs in a context granted clipboard permissions and checks the copied URL.
37 checks Recently Viewed is absent in a fresh context and present after a visit.

Re-baselined movies-969681, series-51025 and movies-634649 for the ShareButton.
The manifest linkCount rise on every card-rendering page is the intended effect
of MediaCard becoming a real anchor.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 10: `CLAUDE.md`

Additive lines only, inside the existing sections. Do not restructure the file.

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Check for a stale "notFound() returns 200" note**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
grep -n "200\|notFound" CLAUDE.md
```
If any line documents `notFound()` returning 200, or the root `loading.tsx`, **delete or rewrite it** — Task 2 fixed that behaviour. At plan time the only relevant line is in the "Layout" section:

```
- No middleware. Route protection is per-page via `getCurrentUser()` …
```

and the "Layout" bullet listing `Root src/app/loading.tsx exists (full-screen Spinner)` may appear in the file; if it does, remove it.

- [ ] **Step 2: Add the routes/layout lines**

In the **Layout** section, append these bullets:

```markdown
- `src/lib/params.ts` is the only place `?page=` and numeric route segments are parsed: `parsePage(raw)` clamps to >= 1 (lenient — a page number only ever reaches TMDB as a number) and `parseId(raw)` is strict `/^\d+$/`, returning `null` for callers to map to `notFound()`. Never re-inline either one.
- `src/lib/metadata.ts` is the only place page metadata is built. `buildMetadata({ title, description?, image? })` produces the `"<Name> | Watch Wave"` title, the description fallback and the `w780` openGraph/twitter image; `image` is a TMDB **backdrop path**, not a URL. Every page's `generateMetadata` funnels through it and **must not throw** — catch the TMDB call and return `buildMetadata({ title: "<generic>" })` on failure, so the page body is still what calls `notFound()`. `siteUrl()` (same file) reads `NEXT_PUBLIC_SITE_URL`, falling back to `http://localhost:3000`, and is used by `app/sitemap.ts` and `app/robots.ts`.
- `app/sitemap.ts` lists the static routes, every `?list=` kind and every genre page for both media types, degrading to the static routes if the genre catalogue fetch fails. `app/robots.ts` disallows `/api/`, `/auth`, `/profiles`, `/favorites`.
- `MediaCard`'s outer element is a plain, non-interactive `<div>`; the card's real link is a sibling, absolutely-positioned `next/link` `Link` inside the `Card` (`aria-label={media.title}`, `z-[15]`, above the image and footer, below the favorites overlay's `z-20`). The favorites `<button>` is never nested inside that anchor — a `<button>` inside an `<a>` is invalid HTML and a nested-interactive a11y hazard — so the overlay div no longer needs `preventDefault`/`stopPropagation`. `mediaHref(media)` is still exported from `MediaCard.tsx` — `Billboard.tsx` imports it.
- `useIsHydrated()` lives in `src/hooks/useIsHydrated.ts` and is shared by `useCurrentUser` and `RecentlyViewed`. Any client component whose first render depends on a browser-only value must gate on it, or React #418 follows.
```

- [ ] **Step 3: Add the 404 rule — the single most important line in this task**

Add a new bullet under **Known quirks (do not "fix" as a side effect of unrelated work)**, or better, a short subsection directly after the **Data flow** section:

```markdown
## `loading.tsx` and HTTP 404 (do not undo)

A `loading.tsx` at **any** segment wraps that segment in a Suspense boundary, and
Next flushes the response head — status included — as soon as the outermost
boundary emits its fallback, before the page body can throw. `notFound()` then
degrades to a client-side swap of the not-found UI under an already-sent `200`.

**Rule: no route whose required data can call `notFound()` may have a
`loading.tsx` at its segment or any ancestor** — which includes the root
`src/app/loading.tsx`, now deleted. Only `/search` and `/favorites` have one,
because neither can 404. A `<Suspense>` *inside* a page or view is fine as long
as the required data was awaited before it; that is how `/movies?list=`,
`/series?list=`, `GenreGridView` and the home page's rows keep their skeletons.

Detail, season, episode and person pages have no skeleton by design: the page
*is* its required data, so a skeleton could only be shown by streaming a 200
first. Next keeps the previous page on screen during the wait.

Behavior checks 33 and 34 in `scripts/visual/behavior.mjs` assert the status
codes. Adding a `loading.tsx` to a 404-capable route will fail them.
```

- [ ] **Step 4: Add the data-flow lines**

In the **Data flow** section, append:

```markdown
- "Recently viewed" is client-only and never touches the server: `src/lib/recent.ts` holds the pure storage rules (key `ww:recent:v1`, max 12, dedupe by `mediaType:id`, newest first, corrupt entries filtered out, every access in a try/catch), `RecordRecentlyViewed` (renders null) writes on mount in both detail views, and `RecentlyViewed` renders the newest `RECENT_DISPLAY` (4) as a home-page row — nothing until hydrated, nothing when empty, so a fresh browser context (what the pixel harness uses) is unchanged.
- `ShareButton` (detail heroes, right of the favorites heart) uses `navigator.share` where available and `navigator.clipboard.writeText` + a HeroUI `toast` otherwise. A dismissed share sheet (`AbortError`) is a decision, not a failure, and does not fall through to the clipboard. HeroUI v3 **does** ship `Toast`; `<Toast.Provider />` is mounted once in `src/providers/providers.tsx`.
```

- [ ] **Step 5: Add the env var**

In the **Env vars** section, after the existing paragraph about `TMBD_IMAGE_BASE_URL`, append:

```markdown
`NEXT_PUBLIC_SITE_URL` is optional and used only by `app/sitemap.ts` and `app/robots.ts`; when unset both fall back to `http://localhost:3000`. Unlike `TMBD_IMAGE_BASE_URL` it is **not** in `next.config.js`'s `env` block, so it is read at request time and changing it on Vercel does not need a rebuild.
```

- [ ] **Step 6: Re-read the whole file**

```bash
cat CLAUDE.md
```
Confirm: no section was reordered, no existing line was deleted except a stale 404/`loading.tsx` claim, and the new bullets sit inside the right sections.

- [ ] **Step 7: Final full verification**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```
Expected: all clean, 242 tests.

- [ ] **Step 8: Commit**

```bash
git add CLAUDE.md
git commit -m "$(cat <<'EOF'
docs: record the loading.tsx/404 rule, params and metadata helpers

The loading.tsx rule is the one most likely to be undone by accident: adding
a loading.tsx to any 404-capable route silently restores the streamed-200 bug.
Behavior checks 33 and 34 guard it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

## Self-review

### Spec coverage

| Spec requirement | Task |
|---|---|
| §3.3 `app/sitemap.ts` — `/`, `/movies`, `/series`, `/people`, `/trending`, `/search`, every `?list=` kind, every genre page | 4 |
| §3.3 `app/robots.ts` — allow all, disallow `/api/`, `/auth`, `/profiles`, `/favorites`, point at the sitemap | 4 |
| §3.3 base URL from `NEXT_PUBLIC_SITE_URL`, fallback `http://localhost:3000` | 3 (`siteUrl`), 4 |
| §3.4 hero holds `DetailFavoriteButton` then `ShareButton` | 8 |
| §3.4 `RecordRecentlyViewed` mounted as the first child of each detail view, renders nothing | 7 |
| §3.5 `MediaCard` → sibling overlay `next/link` `Link` (not a wrapper, so the favorites `<button>` is never nested in the `<a>`), every class kept, harness link counts updated | 5, 9 |
| §3.5 HTTP 404 for `/movies/0`, `/series/0`, `/people/0`, unknown `?list=`, unknown movie/series genre, unknown season/episode | 2 (verified), 9 (checks 33–34) |
| §3.5 `src/lib/params.ts` `parsePage` + `parseId`, used by every list/genre/search page | 1 |
| §3.5 `generateMetadata` on movie, series, season, episode, person, genre, search + list pages; `"<Name> \| Watch Wave"`; description = overview or fixed sentence; `openGraph.images` = backdrop `w780`; 404 returns default metadata, never throws | 3 |
| §3.5 `RecentlyViewed` — `ww:recent:v1`, max 12, newest first, deduped, `MediaGrid`-styled home row, nothing until hydrated, nothing when empty, try/catch everywhere | 6, 7 |
| §3.5 `ShareButton` — `navigator.share`, clipboard fallback, toast, `aria-label="Share"` | 8 |
| §5 Vitest: `params.test.ts`, share fallback, recently-viewed read/write | 1, 6, 7, 8 |
| §5 Behavior: MediaCard's overlay is an anchor; 404 status (incl. unknown season/episode); share copies with clipboard permission granted | 9 (checks 33–37) |
| §5 client chunks must not contain `TMDB_API_KEY` | 9 step 7 |
| §6 `CLAUDE.md` and `scripts/visual/README.md` updates | 9, 10 |

No gaps. D adds no `paths.*` builder, so `paths.test.ts` is untouched — correct, since D introduces no new route.

### Rulings on spec conflicts

1. **"Root cause is `src/app/loading.tsx`; remove it and give each route group that lacks one its own `loading.tsx`" (§3.5) is wrong as written.** Measured: removing the root file alone leaves `/people/0` and both genre pages at 200, because each has its own `loading.tsx`. Adding *more* `loading.tsx` files, as the spec instructs, would have made things worse. **Ruled:** delete `loading.tsx` from every 404-capable route; keep it only on `/search` and `/favorites`; preserve skeletons as in-view `<Suspense>` fallbacks where the required data has already resolved, and add one to the home page's `<Slider>`. Correctness outranks a route-transition skeleton, and detail/season/episode/person pages cannot have both.
2. **A rejected alternative, recorded so it is not re-litigated:** `generateMetadata` runs outside the Suspense boundary, so calling `notFound()` from it would in principle give a 404 *and* keep `loading.tsx`. Rejected — it contradicts §3.5's explicit "a 404 from the fetch inside `generateMetadata` returns the default metadata, never throws", it puts routing control in a metadata function, and it makes every page's 404 depend on a second fetch succeeding in its error path. The simple deletion is empirically verified and has no such coupling.
3. **§3.5's toast fallback.** The spec says "a HeroUI toast (or a 2 s inline 'Link copied' label **if HeroUI v3 has no toast**)". Verified via `mcp__heroui-react__get_component_docs(["Toast"])`: v3 **does** ship `Toast` plus an imperative `toast()` API. **Ruled:** take the toast branch; mount `<Toast.Provider />` once in `src/providers/providers.tsx`. That file is owned by no other sub-project and the provider renders an empty region, so the pixel baseline is unaffected (confirmed in Task 9).
4. **`/trending` and `/people` in the sitemap (§3.3) do not exist when D merges.** D merges first; those routes arrive with A and B. **Ruled:** list them per the spec, with a code comment. Nothing ships from D alone — `program/discovery-polish` only reaches `main` after all four sub-projects merge.
5. **§3.4 says the hero holds the two buttons "in one flex row", but the brief forbids reordering existing lines in the detail views.** `DetailFavoriteButton` is absolutely positioned and is not D's file to edit. **Ruled:** give `ShareButton`'s call site its own absolute wrapper offset by exactly one button width plus a gap, producing the same visual row with an insert-only edit.
6. **`RECENT_MAX` is 12 but the home row shows 4.** §3.5 mandates the 12-entry storage cap but does not fix the render count. **Ruled:** `RECENT_DISPLAY = 4`, matching every sibling row on the home page at the grid's `lg:grid-cols-4` breakpoint; the remaining entries stay in storage.
7. **Out of scope, noted:** `/favorites` keeps its `loading.tsx`, so its signed-out `redirect()` to `/auth` is a client-side swap under a 200 rather than a server redirect. The spec's 404 list does not include it and the harness already documents the behaviour via `finalUrl`. Left alone deliberately.

### Placeholder scan

No "TBD", no "add appropriate error handling", no "similar to Task N", no "write tests for the above". Every code step carries complete, runnable code; every verification step carries the exact command and its expected output. Three steps deliberately end in a `grep` whose result decides the action (Task 2 step 5's unused-skeleton deletion, Task 3 steps 6/7's field-name confirmation) — each states the expected result and the fallback, which is verification, not a placeholder.

### Type consistency

- `parsePage(raw: string | undefined): number` and `parseId(raw: string | undefined): number | null` — defined in Task 1, used with those exact signatures in Tasks 1 and 3.
- `buildMetadata({ title, description?, image? })` — defined in Task 3, called in Task 3 (nine pages); `siteUrl()` defined in Task 3, used in Task 4 by both `sitemap.ts` and `robots.ts`; `SITE_NAME` defined in Task 3, used in Task 3's genre descriptions.
- `RecentItem`, `RECENT_KEY`, `RECENT_MAX`, `RECENT_DISPLAY` — defined in Task 6 (`src/lib/types/recent.ts`), used in Task 6's tests and Task 7's `RecentlyViewed`; `RECENT_KEY` also used by Task 9's check 37 as the literal `'ww:recent:v1'`, which matches.
- `pickSummary` / `mergeRecent` / `readRecent` / `recordRecent` — defined in Task 6, consumed in Task 7. No renames.
- `useIsHydrated(): boolean` — created in Task 7 step 1, consumed by `useCurrentUser.ts` (same name it used privately) and `RecentlyViewed.tsx`.
- `ShareButton({ title }: { title: string })` — one prop, matching both call sites in Task 8 step 6 and the test in step 1.
- `mediaHref` keeps its name, location and signature through Task 5, so `Billboard.tsx`'s import is unaffected.
- Behavior check numbers 33–37 are D's allotment and do not collide with A (21–24), B (25–28) or C (29–32).
