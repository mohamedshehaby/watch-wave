# Your Library 2 — Watchlist and Watched Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every movie and series a per-user status (watchlist or watched) set from the detail hero, and a `/watchlist` page that lists both.

**Architecture:** One `"use server"` action file over the `WatchStatus` table (already migrated by sub-project 1), copying the contract of `src/lib/actions/favorites.ts`. The hero control is a client component that reads its own state with `useQuery` after hydration and mutates optimistically through the query cache. `/watchlist` is a `force-dynamic` server page whose tabs are URL-driven and generated from one array.

**Tech Stack:** Next.js 16 App Router, React 19, Prisma 6 (Neon Postgres), TanStack Query 5, Zod 4, HeroUI v3 `Tabs`, Vitest + Testing Library, Playwright harness.

**Spec:** `docs/superpowers/specs/2026-12-02-your-library-design.md` — sections "Shared rules for every new server action", "2. Watchlist and watched" and "Interface contract" are binding. `CLAUDE.md` at the repo root is binding.

## Global Constraints

- Work only in worktree `.worktrees/yl-2-watchlist`, branch `feat/yl-2-watchlist`, branched from and merged into `program/your-library`. Never commit to `main`.
- **Files this plan may touch, and no others:** `src/lib/actions/watchStatus.ts`, `src/lib/actions/watchStatus.test.ts`, `src/app/watchlist/**`, `src/features/library/**` except `HeroLibraryControls.tsx`, `scripts/visual/signed-in/watchlist.mjs`.
- **Never edit:** `CLAUDE.md`, `prisma/schema.prisma`, `src/app/paths.ts`, `src/app/page.tsx`, `MovieDetailsView.tsx`, `SeriesDetailsView.tsx`, `HeroLibraryControls.tsx`, `NavbarAuthAvatar.tsx`, `package.json`, `scripts/visual/{shoot,behavior,signed-in}.mjs`, `app/sitemap.ts`, `app/robots.ts`, anything under `src/features/favorites/` or `src/features/ratings/`. If one seems to need a change, stop and report.
- Signed out, every existing page is pixel-identical to today: `StatusControls` returns `null` when there is no session, before hydration, and until its query resolves.
- No awaited database read before any detail page's first byte; the status is fetched by the client after hydration.
- Hrefs come from `paths.*()`; `?page=` is parsed only by `parsePage` (`src/lib/params.ts`); metadata only through `buildMetadata` (`src/lib/metadata.ts`); the page title is a raw `<h1>` (the `Heading` component only implements `h2`).
- HeroUI v3 API is never written from memory. Before writing or changing any HeroUI JSX, load the `heroui-react` skill and read the component's docs through the heroui-react MCP tools (`get_component_docs`), then cross-check against the in-repo usage named in the task.
- Mutations validate with zod and return `{ error: "unauthenticated" }` with no session; reads return an empty result. Nothing throws for a missing session.
- A `"use server"` file may export only async functions — no exported constants or types with runtime values from `watchStatus.ts`.
- The "Rated" tab is not built here; until the integration pass adds its entry, `?tab=rated` behaves like any unknown tab.
- No new dependencies. Test credentials never appear in commits, logs or chat.
- This worktree's server runs on port **3102** in every command (other worktrees run servers at the same time), never 3100. `npm run visual:behavior -- <url>` hands the URL only to `spa-nav.mjs` (see `scripts/visual/README.md`), so the behavior checks are run as `node scripts/visual/behavior.mjs <url> && node scripts/visual/spa-nav.mjs <url>`.

## Review Focus

1. `/watchlist?tab=watched&page=99` when there are only two pages — the user expects the list, not an empty-state message claiming nothing is saved. Redirect to the tab's first page (Task 4, test "redirects to the tab's first page when the page is past the end").
2. Rapid double-click, or bookmark then check before the first request returns — expect one status, not a race. Both buttons are disabled while a mutation is pending (Task 2, test "disables both buttons while a mutation is pending").
3. The session expires while a detail page is open — the click must not leave a button looking pressed. Roll back on `{ error: "unauthenticated" }` (Task 2, test "rolls back when the server answers unauthenticated").
4. A saved title TMDB has since removed (details 404) — the rest of the grid still renders (Task 4, test "skips a row whose TMDB lookup fails").
5. A server action called directly with garbage (`page` of `NaN`, `-3`, `1.5`; `status` of `"rated"`) — a negative `skip` must never reach Prisma (Task 1, tests "falls back to page 1 for a non-positive or fractional page" and "rejects an unknown status").

Accepted limit, not fixed here: after changing a status, the browser's Back button may show `/watchlist` from the router cache; a fresh navigation always shows current data.

---

### Task 1: `watchStatus` server actions

**Files:**
- Create: `src/lib/actions/watchStatus.ts`
- Test: `src/lib/actions/watchStatus.test.ts`
- Pattern: `src/lib/actions/favorites.ts`, `src/lib/actions/favorites.test.ts`

**Interfaces:**
- Consumes (sub-project 1): `currentUserId(): Promise<string | null>` from `@/lib/auth/currentUserId`; `LibraryMedia`, `WatchStateValue`, `Unauthenticated`, `MediaType` from `@/lib/types`; Prisma model `WatchStatus` (`userId, mediaType, tmdbId, title, posterPath, status, updatedAt`; unique `userId_mediaType_tmdbId`), enum `WatchState { WATCHLIST WATCHED }`.
- Produces:
  - `setWatchStatus(input: LibraryMedia & { status: WatchStateValue | null }): Promise<{ status: WatchStateValue | null } | Unauthenticated>`
  - `getWatchStatus(mediaType: MediaType, tmdbId: number): Promise<WatchStateValue | null>`
  - `getWatchStatusPage(status: WatchStateValue, page: number): Promise<{ items: WatchStatus[]; total: number; pageSize: number }>` — `pageSize` is always `20`
  - `getWatchStatusCounts(): Promise<{ watchlist: number; watched: number }>`
  - `getWatchedKeys(): Promise<string[]>` — `"mediaType:tmdbId"`

- [ ] **Step 0: Preflight**

Run: `git branch --show-current && ls src/lib/auth/currentUserId.ts src/lib/types/library.ts src/features/library/StatusControls.tsx src/features/library/HeroLibraryControls.tsx scripts/visual/signed-in.mjs && grep -n "watchlist" src/app/paths.ts && grep -n "model WatchStatus" -A14 prisma/schema.prisma`
Expected: `feat/yl-2-watchlist`, all five files listed, a `watchlist:` entry in `paths.ts`, and the model. If anything is missing, sub-project 1 is not merged: stop and report. Run `npm install && npx prisma generate` if `node_modules` is absent, and `(cd scripts/visual && npm install)` if `scripts/visual/node_modules` is absent (the harness has its own gitignored `package.json`).

- [ ] **Step 1: Write the failing tests**

Mocks, hoisted as in `favorites.test.ts`: `vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }))` and `vi.mock("@/lib/db", () => ({ default: { watchStatus: { upsert, deleteMany, findUnique, findMany, count } } }))`. `const media = { mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" } as const`. Signed in means `mockCurrentUserId.mockResolvedValue("user1")`.

```ts
describe("setWatchStatus", () => {
  it("returns { error: unauthenticated } with no session, without touching the db")
  // expect(result).toEqual({ error: "unauthenticated" }); upsert and deleteMany not called
  it("upserts WATCHLIST on the composite key and returns { status: 'watchlist' }")
  // expect(upsert).toHaveBeenCalledWith({
  //   where: { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 969681 } },
  //   create: { userId: "user1", ...media, status: "WATCHLIST" },
  //   update: { status: "WATCHLIST", title: "T", posterPath: "/p.jpg" },
  // }); deleteMany not called
  it("upserts WATCHED for status 'watched'")
  it("deletes the row for status null and returns { status: null }")
  // expect(deleteMany).toHaveBeenCalledWith({ where: { userId: "user1", mediaType: "movie", tmdbId: 969681 } }); upsert not called
  it("rejects an invalid tmdbId")                       // tmdbId: -1 → rejects.toThrow()
  it("rejects an empty title")
  it("rejects an unknown status")                       // status: "rated" as never → rejects.toThrow(); db untouched
});

describe("getWatchStatus", () => {
  it("returns null when signed out, without touching the db")
  it("returns null when no row exists")
  it("maps WATCHED to 'watched' and WATCHLIST to 'watchlist'")
  // findUnique called with { where: { userId_mediaType_tmdbId: {...} }, select: { status: true } }
});

describe("getWatchStatusPage", () => {
  it("returns { items: [], total: 0, pageSize: 20 } when signed out, without touching the db")
  it("returns page 2 newest first")
  // findMany → rows, count → 45; expect(await getWatchStatusPage("watched", 2)).toEqual({ items: rows, total: 45, pageSize: 20 })
  // expect(findMany).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHED" }, orderBy: { updatedAt: "desc" }, skip: 20, take: 20 })
  it("falls back to page 1 for a non-positive or fractional page")
  // for (const page of [0, -3, 1.5, NaN]) → findMany last called with expect.objectContaining({ skip: 0, take: 20 })
  it("rejects an unknown status")                       // "rated" as never → rejects.toThrow()
});

describe("getWatchStatusCounts", () => {
  it("returns zeros when signed out, without touching the db")
  it("counts each status for the user")
  // count resolves 12 for where.status "WATCHLIST", 48 for "WATCHED" → { watchlist: 12, watched: 48 }
});

describe("getWatchedKeys", () => {
  it("returns [] when signed out")
  it("maps watched rows to mediaType:tmdbId strings")
  // findMany called with { where: { userId: "user1", status: "WATCHED" }, select: { mediaType: true, tmdbId: true } }
  // → ["movie:969681", "tv:51025"]
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- --run src/lib/actions/watchStatus.test.ts`
Expected: FAIL, cannot resolve `@/lib/actions/watchStatus`.

- [ ] **Step 3: Implement the five functions in `src/lib/actions/watchStatus.ts`**

Decisions the tests do not fully determine:
- Module-private `const PAGE_SIZE = 20` (matches the 20-card TMDB grids elsewhere) and `const TO_DB = { watchlist: "WATCHLIST", watched: "WATCHED" } as const satisfies Record<WatchStateValue, WatchState>`, with `WatchState`/`WatchStatus` imported as types from `@prisma/client`.
- `setWatchStatus` parses with zod **before** the session check (same order as `toggleFavorite`): `mediaType: z.enum(["movie","tv"])`, `tmdbId: z.number().int().positive()`, `title: z.string().min(1)`, `posterPath: z.string().nullable()`, `status: z.enum(["watchlist","watched"]).nullable()`.
- Clearing uses `deleteMany` (not `delete`), so clearing a row that is already gone is not an error.
- `getWatchStatusPage` parses `status` with the same enum (throws on unknown) and `page` with `z.number().int().min(1).catch(1)`; `findMany` and `count` run in `Promise.all`.
- `getWatchStatus` parses `mediaType`/`tmdbId` with the same field schemas (throws on bad input).
- `updatedAt` is `@updatedAt` in sub-project 1's schema (contract), so neither `create` nor `update` sets it.

- [ ] **Step 4: Run to verify pass**

Run: `npm test -- --run src/lib/actions/watchStatus.test.ts && npx tsc --noEmit`
Expected: all tests PASS; tsc prints nothing.

- [ ] **Step 5: Commit**

```bash
git add src/lib/actions/watchStatus.ts src/lib/actions/watchStatus.test.ts
git commit -m "feat(watchlist): watch status server actions"
```

---

### Task 2: `StatusControls` hero toggles

**Files:**
- Modify: `src/features/library/StatusControls.tsx` (replace the placeholder body; keep the default export and the `LibraryMedia` props)
- Test: `src/features/library/StatusControls.test.tsx`
- Pattern: `src/features/favorites/FavoriteButton.tsx` and its test; `src/hooks/useCurrentUser.ts`

**Interfaces:**
- Consumes: `setWatchStatus`, `getWatchStatus` (Task 1); `useCurrentUser(): { user, isLoading, error }` — already gated on `useIsHydrated`, and it shares the `["user"]` query the navbar already runs, so no extra request.
- Produces: default export `StatusControls(props: LibraryMedia)`, rendering a fragment of exactly two `<button>`s (bookmark first, then check) or `null`. `HeroLibraryControls` supplies the positioned flex row; this component adds no wrapper and no positioning.
- Accessible names (the harness and sub-project 5b/integration select on these):
  | Button | Inactive | Active |
  |---|---|---|
  | bookmark | `Add to watchlist` | `Remove from watchlist` |
  | check | `Mark as watched` | `Mark as unwatched` |
  Each carries `aria-pressed`.
- Query key: `["watchStatus", mediaType, tmdbId]`.

**HeroUI:** this component uses plain `<button>` elements, exactly like its hero siblings `FavoriteButton` and `ShareButton`; no HeroUI import is expected. If you decide a HeroUI component is needed (e.g. a tooltip), stop and check it through the `heroui-react` skill and MCP docs first.

- [ ] **Step 1: Write the failing tests**

Setup: `vi.mock("@/lib/actions/watchStatus", () => ({ getWatchStatus: vi.fn(), setWatchStatus: vi.fn() }))`; `vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }))`. `renderControls()` wraps in a fresh `QueryClientProvider` (`retry: false`) with props `{ mediaType: "movie", tmdbId: 969681, title: "Test Movie", posterPath: null }`. `signedIn()` = `useCurrentUser` returns `{ user: { id: "user1" }, isLoading: false, error: null }`; `signedOut()` = `{ user: null, isLoading: false, error: null }`.

```tsx
it("renders nothing and never queries when signed out")
// expect(container).toBeEmptyDOMElement(); expect(getWatchStatus).not.toHaveBeenCalled()
it("renders nothing while the current user is still loading")
// { user: undefined, isLoading: true } → empty, getWatchStatus not called
it("renders nothing until the status query resolves")
// signedIn(); getWatchStatus → new Promise(() => {}) → container stays empty
it("shows both buttons unpressed when the title has no status")
// getWatchStatus → null; findByRole "Add to watchlist" and "Mark as watched", both aria-pressed="false"
it("shows the bookmark pressed for 'watchlist'")
// "Remove from watchlist" aria-pressed="true"; "Mark as watched" aria-pressed="false"
it("optimistically sets watchlist and sends the full media payload")
// setWatchStatus → { status: "watchlist" }; click "Add to watchlist"
// immediately: "Remove from watchlist" pressed
// await waitFor: setWatchStatus calledWith({ mediaType: "movie", tmdbId: 969681, title: "Test Movie", posterPath: null, status: "watchlist" })
it("replaces watchlist with watched when the check is chosen")
// start "watchlist"; click "Mark as watched" → calledWith(objectContaining({ status: "watched" }))
// "Mark as unwatched" pressed, "Add to watchlist" unpressed
it("clears the status when the active button is chosen")
// start "watched"; click "Mark as unwatched" → calledWith(objectContaining({ status: null })); both unpressed
it("disables both buttons while a mutation is pending")
// setWatchStatus → never resolves; click bookmark → both buttons toBeDisabled(); setWatchStatus toHaveBeenCalledTimes(1) after a second click
it("rolls back when the mutation rejects")
// start null; setWatchStatus rejects; click bookmark → waitFor "Add to watchlist" aria-pressed="false"
it("rolls back when the server answers unauthenticated")
// setWatchStatus → { error: "unauthenticated" } → waitFor "Add to watchlist" aria-pressed="false"
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- --run src/features/library/StatusControls.test.tsx`
Expected: FAIL on every `findByRole` test (the placeholder renders nothing); the three "renders nothing" tests may already pass.

- [ ] **Step 3: Implement `StatusControls`**

- `"use client"`. `const { user } = useCurrentUser()`; `useQuery({ queryKey, queryFn: () => getWatchStatus(mediaType, tmdbId), enabled: Boolean(user) })`. Return `null` when `!user` or `data === undefined` (`null` is a resolved "no status").
- `useMutation<…, Error, WatchStateValue | null, { previous: WatchStateValue | null }>` with `mutationFn: (status) => setWatchStatus({ mediaType, tmdbId, title, posterPath, status })`. Optimistic state lives in the query cache, not `useState`: `onMutate` cancels the query, snapshots `previous`, `setQueryData(queryKey, next)`; `onError` restores `previous`; `onSuccess` restores `previous` if `"error" in result` and additionally `invalidateQueries({ queryKey: ["user"] })` (the session is gone, so the controls disappear), otherwise `setQueryData(queryKey, result.status)`.
- Click on a button whose value equals the current status mutates with `null`, otherwise with that value. Both buttons take `disabled={isPending}`.
- Icons from `react-icons/fa6` (already a dependency): `FaBookmark` / `FaRegBookmark`, `FaCircleCheck` / `FaRegCircleCheck`; the filled icon gets `text-accent`, as `FaHeart` does.
- Button classes (the share button's, plus the disabled pair): `"flex size-11 items-center justify-center rounded-full bg-black/50 text-xl text-white transition hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-70"`.

- [ ] **Step 4: Run to verify pass**

Run: `npm test -- --run src/features/library && npx tsc --noEmit && npm run lint`
Expected: PASS; no type or lint errors.

- [ ] **Step 5: Commit**

```bash
git add src/features/library/StatusControls.tsx src/features/library/StatusControls.test.tsx
git commit -m "feat(watchlist): watchlist and watched toggles in the detail hero"
```

---

### Task 3: Tab vocabulary and `WatchlistTabs`

**Files:**
- Create: `src/features/library/watchlistTabs.ts`, `src/features/library/WatchlistTabs.tsx`
- Test: `src/features/library/watchlistTabs.test.ts`, `src/features/library/WatchlistTabs.test.tsx`
- Pattern: `src/features/media/TrendingToggle.tsx`, `TrendingToggle.test.tsx`, `src/lib/types/trending.ts`

**Interfaces:**
- Consumes: `WatchlistTab` from `@/lib/types`; `paths.watchlist(tab?: WatchlistTab, page?: number)`.
- Produces:
  - `WATCHLIST_TABS: readonly { id: WatchlistTab; label: string; emptyText: string }[]` — exactly these two entries, in this order:
    - `{ id: "watchlist", label: "Watchlist", emptyText: "Your watchlist is empty. Use the bookmark on any movie or series to save it for later." }`
    - `{ id: "watched", label: "Watched", emptyText: "Nothing marked as watched yet." }`
  - `DEFAULT_WATCHLIST_TAB: WatchlistTab = "watchlist"`
  - `parseWatchlistTab(raw: string | undefined): WatchlistTab` — the id of the matching `WATCHLIST_TABS` entry, else the default. It must derive from the array, so the integration pass enables `?tab=rated` by adding one entry.
  - `WatchlistTabs({ tab, counts }: { tab: WatchlistTab; counts: Partial<Record<WatchlistTab, number>> })` — default export, client. One `Tabs.Tab` per `WATCHLIST_TABS` entry; a tab's accessible name is `"<label> <count>"` (e.g. `Watchlist 12`), or just the label when its count is absent.

- [ ] **Step 1: Write the failing tests**

```ts
// watchlistTabs.test.ts
it("lists Watchlist then Watched")
// expect(WATCHLIST_TABS.map((t) => t.id)).toEqual(["watchlist", "watched"])
it("parses a known tab")                          // parseWatchlistTab("watched") === "watched"
it("falls back to watchlist for a missing, unknown or not-yet-enabled tab")
// for (const raw of [undefined, "", "bogus", "WATCHED", "rated"]) expect(parseWatchlistTab(raw)).toBe("watchlist")
// comment in the test: the integration pass removes "rated" from this list when it adds the Rated entry
```

```tsx
// WatchlistTabs.test.tsx — next/navigation mock and ResizeObserver stub copied from TrendingToggle.test.tsx
it("renders one tab per entry with its count, the current one selected")
// render(<WatchlistTabs tab="watched" counts={{ watchlist: 12, watched: 48 }} />)
// getByRole("tab", { name: "Watchlist 12" }) aria-selected="false"
// getByRole("tab", { name: "Watched 48" }) aria-selected="true"
// expect(screen.getAllByRole("tab")).toHaveLength(2)
it("pushes the bare /watchlist URL for the default tab")
// tab="watched"; click "Watchlist 12" → expect(push).toHaveBeenCalledWith("/watchlist")
it("pushes ?tab=watched and drops the page")
// tab="watchlist"; click "Watched 48" → expect(push).toHaveBeenCalledWith("/watchlist?tab=watched")
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- --run src/features/library/watchlistTabs.test.ts src/features/library/WatchlistTabs.test.tsx`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement both files**

**HeroUI:** load the `heroui-react` skill and read the `Tabs` docs through the heroui-react MCP before writing the JSX; confirm `selectedKey` / `onSelectionChange` / `Tabs.ListContainer` / `Tabs.List` / `Tabs.Tab` / `Tabs.Indicator` against both the docs and `TrendingToggle.tsx`. Hold no state: `selectedKey={tab}`, `onSelectionChange={(key) => router.push(paths.watchlist(key as WatchlistTab))}`. `Tabs.List aria-label="Library lists"`. The count renders inside the tab as `<span className="text-white/60">{count}</span>` after the label, separated by a space.

- [ ] **Step 4: Run to verify pass**

Run: same command as Step 2, then `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/library/watchlistTabs.ts src/features/library/watchlistTabs.test.ts src/features/library/WatchlistTabs.tsx src/features/library/WatchlistTabs.test.tsx
git commit -m "feat(watchlist): URL-driven watchlist tabs"
```

---

### Task 4: `/watchlist` route, view and grid

**Files:**
- Create: `src/features/library/WatchStatusGrid.tsx`, `src/features/library/WatchlistView.tsx`, `src/app/watchlist/page.tsx`, `src/app/watchlist/loading.tsx`, `src/app/watchlist/error.tsx`
- Test: `src/features/library/WatchStatusGrid.test.tsx`, `src/features/library/WatchlistView.test.tsx`
- Pattern: `src/features/favorites/{FavoritesGrid,FavoritesView}.tsx`, `src/app/favorites/*`, `src/app/trending/page.tsx`, `src/features/media/MediaGrid.test.tsx` (async server components are tested as `render(await Component(props))`)

**Interfaces:**
- Consumes: `getWatchStatusPage`, `getWatchStatusCounts` (Task 1); `WATCHLIST_TABS`, `parseWatchlistTab`, `WatchlistTabs` (Task 3); `getCurrentUser()` from `@/lib/queries/apiAuth`; `Pagination({ total })` from `@/components/Pagination` (`total` = number of pages; it reads the current page from the URL and keeps `tab`); `parsePage`; `buildMetadata`; `MediaCard({ media })`; `getMovieDetails`, `getTvShowDetails`.
- Produces:
  - `WatchStatusGrid({ items }: { items: WatchStatus[] })` — async server component.
  - `WatchlistView({ tab, page }: { tab: WatchlistTab; page: number })` — async server component.
  - Route `/watchlist?tab=&page=`.

- [ ] **Step 1: Write the failing tests**

```tsx
// WatchStatusGrid.test.tsx — mock next/image and next/navigation as MediaGrid.test.tsx does;
// vi.mock("@/lib/tmdb/movies", …getMovieDetails) and "@/lib/tmdb/series" (…getTvShowDetails)
it("renders one card per row, in row order, without a favorite button")
// rows: [{ mediaType: "tv", tmdbId: 51025 }, { mediaType: "movie", tmdbId: 969681 }]
// links = screen.getAllByRole("link"); names → ["Show", "Movie"]; hrefs "/series/51025", "/movies/969681"
// expect(screen.queryByRole("button", { name: /favorites/ })).not.toBeInTheDocument()
it("skips a row whose TMDB lookup fails")
// getMovieDetails rejects; vi.spyOn(console, "warn") → 1 link rendered, warn called once
it("says the titles could not be loaded when every lookup fails")
// screen.getByText("Could not load these titles right now.")
```

```tsx
// WatchlistView.test.tsx
// vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }))
// mock @/lib/queries/apiAuth, @/lib/actions/watchStatus; stub WatchStatusGrid → <div data-testid="grid">{items.length}</div>,
// WatchlistTabs → <div data-testid="tabs">{JSON.stringify({ tab, counts })}</div>, Pagination → <div data-testid="pagination">{total}</div>
it("redirects to /auth when signed out, before reading any status")
// getCurrentUser → null; await expect(WatchlistView({ tab: "watchlist", page: 1 })).rejects.toThrow("REDIRECT:/auth")
// getWatchStatusPage and getWatchStatusCounts not called
it("renders the h1, the tabs with both counts, and the grid")
// counts { watchlist: 12, watched: 48 }; page { items: [row, row], total: 12, pageSize: 20 }
// getByRole("heading", { level: 1, name: "Watchlist" }); tabs text contains '"watchlist":12' and '"watched":48'; grid text "2"
// expect(getWatchStatusPage).toHaveBeenCalledWith("watchlist", 1); no pagination
it("shows the active tab's empty state and no grid when it has no rows")
// tab "watched", total 0 → getByText("Nothing marked as watched yet."); queryByTestId("grid") null
// tab "watchlist", total 0 → getByText(/^Your watchlist is empty\./)
it("paginates with the page count when the tab has more than one page")
// total 45, pageSize 20 → getByTestId("pagination") text "3"
it("redirects to the tab's first page when the page is past the end")
// tab "watched", page 99, { items: [], total: 45, pageSize: 20 } → rejects.toThrow("REDIRECT:/watchlist?tab=watched")
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- --run src/features/library/WatchStatusGrid.test.tsx src/features/library/WatchlistView.test.tsx`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement `WatchStatusGrid` and `WatchlistView`**

- `WatchStatusGrid`: the `Promise.allSettled` body of `FavoritesGrid`, with the `console.warn` message `watch status ${mediaType}:${tmdbId} unavailable`, grid classes `"grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4"`, and `<MediaCard media={media} />` **without** `initialIsFavorite` (so no heart; the integration pass adds the rating badge). Do not import or modify `FavoritesGrid`.
- `WatchlistView`, in this order: `getCurrentUser()` → `redirect(paths.auth())`; `Promise.all([getWatchStatusCounts(), getWatchStatusPage(tab, page)])`; if `items.length === 0 && total > 0` → `redirect(paths.watchlist(tab))`. Then `Container` with `className="flex flex-col gap-8 pt-24 lg:pt-32"`, `<h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Watchlist</h1>` (same classes as `/trending`), `<WatchlistTabs tab={tab} counts={counts} />`, then either `<p className="py-16 text-center text-white/60">{emptyText}</p>` (from the tab's `WATCHLIST_TABS` entry) or the grid followed by `<Pagination total={Math.ceil(total / pageSize)} />` only when that is greater than 1.
- `getWatchStatusPage` takes `WatchStateValue`, not `WatchlistTab`: narrow `tab` with a type guard, not a cast; the `"rated"` branch belongs to the integration pass.

- [ ] **Step 4: Create the route files**

- `page.tsx`: `export const dynamic = "force-dynamic";` `export const metadata: Metadata = buildMetadata({ title: "Watchlist", description: "Movies and series you want to watch and have watched." });` default export awaits `searchParams: Promise<{ tab?: string; page?: string }>` and returns `<WatchlistView tab={parseWatchlistTab(tab)} page={parsePage(page)} />`. The page never calls `notFound()`.
- `loading.tsx`: same as `src/app/favorites/loading.tsx` (allowed: this route cannot 404).
- `error.tsx`: same as `src/app/favorites/error.tsx`, component `WatchlistError`, copy `Could not load your watchlist right now.`

**HeroUI:** `loading.tsx` reuses `ListSkeleton` unchanged; no new HeroUI JSX in this task. If you add any, check it through the `heroui-react` skill and MCP docs first.

- [ ] **Step 5: Run to verify pass**

Run: `npm test -- --run src/features/library && npx tsc --noEmit && npm run lint && npm run build`
Expected: tests PASS; build output lists `/watchlist` as dynamic (`ƒ`).

- [ ] **Step 6: Commit**

```bash
git add src/features/library/WatchStatusGrid.tsx src/features/library/WatchStatusGrid.test.tsx src/features/library/WatchlistView.tsx src/features/library/WatchlistView.test.tsx src/app/watchlist
git commit -m "feat(watchlist): /watchlist page with watchlist and watched tabs"
```

---

### Task 5: Signed-in behavior script

**Files:**
- Create: `scripts/visual/signed-in/watchlist.mjs`
- Do not edit: `scripts/visual/signed-in.mjs` (sub-project 1's runner). A check returns a detail string and throws to fail, as in `scripts/visual/behavior.mjs:9-27`.

**Interfaces:**
- Consumes: the runner's `ctx: { page, base, test }` — `page` is already signed in as the seeded user; `test(name, fn)` or `test(name, viewport, fn)`, where `fn` receives that shared signed-in `page`. Fixed ids: movie `969681`, series `51025` (the harness's detail ids).
- Produces: `export default async function ({ page, base, test })`.

- [ ] **Step 1: Write the script**

One `test(...)` call per bullet, named `W1`…`W7`, role/label selectors only. First, so the script is re-runnable: open the movie page and click `Remove from watchlist` or `Mark as unwatched` if either exists.

- **W1** `/movies/969681`: `Add to watchlist` and `Mark as watched` visible, `aria-pressed="false"`, both left of the `Share` button. `/series/51025` shows the same two.
- **W2** click `Add to watchlist` → `Remove from watchlist` pressed; still pressed after `page.reload()` (persisted, not just optimistic).
- **W3** click `Mark as watched` → `Mark as unwatched` pressed, `Add to watchlist` unpressed.
- **W4** `/watchlist?tab=watched` → status 200, `h1` "Watchlist", the `Watched …` tab selected with a count ≥ 1, and `a[href="/movies/969681"]` present. `/watchlist` has no such link.
- **W5** on `/watchlist?tab=watched`, click the `Watchlist …` tab → URL is exactly `/watchlist` and that tab is selected. `/watchlist?tab=bogus` → status 200, Watchlist tab selected.
- **W6** on `/movies/969681`, click `Mark as unwatched` → both unpressed; `/watchlist?tab=watched` no longer has the link, and shows `Nothing marked as watched yet.` when its count is 0.
- **W7** signed out, in a fresh context (`page.context().browser().newContext()`, closed afterwards): `/watchlist` ends on `/auth`; `/movies/969681` has no `Add to watchlist` or `Mark as watched` button after `networkidle`.

- [ ] **Step 2: Run it**

```bash
npm run build && (PORT=3102 npm run start &) && sleep 5
npm run visual:signed-in -- http://localhost:3102
```

Expected: `e2e user ready`, then `W1`–`W7` PASS with no console errors. The npm script's seed step creates this worktree's `.env.e2e` on first run; never print its contents.

- [ ] **Step 3: Commit**

```bash
git add scripts/visual/signed-in/watchlist.mjs
git commit -m "test(watchlist): signed-in behavior checks"
```

---

### Task 6: Final verification

**Files:** none created. Fix failures in the owning task's files only.

- [ ] **Step 1: Static checks and unit tests** (the project's `verify` skill)

Run: `npm run lint && npx tsc --noEmit && npm test -- --run && npm run build`
Expected: zero lint errors, no tsc output, every Vitest file passes, build succeeds.

- [ ] **Step 2: Signed-out behavior and status codes**

With the production build running on port 3102:
Run: `node scripts/visual/behavior.mjs http://localhost:3102 && node scripts/visual/spa-nav.mjs http://localhost:3102`
Expected: every check PASS, including 33 and 34 (HTTP 404s and 200s) and the favorites checks 19–20.

- [ ] **Step 3: Signed-out pixels**

```bash
npm run visual:shoot -- scripts/visual/out/yl-2 http://localhost:3102
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/yl-2 scripts/visual/out/yl-2-report
cat scripts/visual/out/yl-2-report/report.md
```

Expected: the fixed-id detail pages (`movies-969681-*`, `series-51025-*`, `movies-634649-*`) are under the 0.5% threshold — a hero difference there means `StatusControls` rendered signed out, a Task 2 bug. Live-ranking pages may drift (README "Live data drift"); confirm a suspect page by shooting `program/your-library` too. Do not re-baseline.

- [ ] **Step 4: Signed-in checks**

Run: `npm run visual:signed-in -- http://localhost:3102`
Expected: `W1`–`W7` PASS.

- [ ] **Step 5: Ownership check**

Run: `git diff --name-only program/your-library...HEAD`
Expected: only the paths Global Constraints allows. Revert anything else before hand-back.

- [ ] **Step 6: Hand back**

Report commits, test counts, the pixel-report summary line, and what is left for the integration pass: the `rated` entry in `WATCHLIST_TABS` and its branch in `WatchlistView`, the `"rated"` case in `watchlistTabs.test.ts`, the rating badge on cards, `robots.ts`, `CLAUDE.md`. Do not merge; the coordinator does.
