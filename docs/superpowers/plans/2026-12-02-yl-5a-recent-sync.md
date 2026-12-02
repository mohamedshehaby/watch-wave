# Synced Recently Viewed (Your Library 5a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When signed in, detail-page visits are stored on the account (`RecentView` table) and the home "Recently Viewed" row shows that server list; when signed out, both components behave exactly as they do today.

**Architecture:** One new `"use server"` file, `src/lib/actions/recentViews.ts`, reuses `pickSummary`, `isRecentItem` and `RECENT_MAX` so the storage rules keep a single definition in `src/lib/recent.ts`. The two existing client components branch on `useCurrentUser()`: signed in goes to the action / a `useQuery`, signed out goes to the untouched localStorage path. The two stores never mix: no merge, no fallback from one to the other.

**Tech Stack:** Next.js 16 server actions, Prisma 6 (`RecentView`), zod 4, TanStack Query 5, Vitest + RTL, Playwright (signed-in harness).

**Spec:** `docs/superpowers/specs/2026-12-02-your-library-design.md` (section "5a. Synced recently viewed" and "Interface contract"). Read it and `CLAUDE.md` before starting.

**Workspace:** worktree `.worktrees/yl-5a-recent-sync`, branch `feat/yl-5a-recent-sync`, branched from `program/your-library` with sub-project 1 merged. First step of Task 1: `npm install && npx prisma generate && (cd scripts/visual && npm install)` (the harness has its own gitignored `package.json`), and confirm `.env` is the copy pointing at the Neon branch `your-library-dev`.

## Global Constraints

- Contract signatures, verbatim: `recordRecentView(summary: MediaSummary): Promise<{ ok: true } | Unauthenticated>`; `getRecentViews(): Promise<RecentItem[]>`. Use `currentUserId()` from `@/lib/auth/currentUserId` and `Unauthenticated` from `@/lib/types`.
- A missing session never throws: the mutation returns `{ error: "unauthenticated" }`, the read returns `[]`.
- Signed-in views are **not** written to local storage; local entries are **never** merged into an account.
- Signed-out behaviour and pixels are identical to today. The row renders nothing until hydrated and nothing when empty.
- Files this plan may touch, and no others: `src/lib/actions/recentViews.ts` (+ test), `src/lib/recent.ts` (+ test), `src/features/media/{RecentlyViewed,RecordRecentlyViewed}.tsx` (+ tests), `scripts/visual/signed-in/recent.mjs`.
- Do **not** edit `CLAUDE.md`, `prisma/schema.prisma`, `src/app/paths.ts`, `src/app/page.tsx`, either detail view, `package.json`, `src/hooks/useCurrentUser.ts`, or `scripts/visual/{shoot,behavior,signed-in}.mjs`.
- Existing assertions in `recent.test.ts`, `RecentlyViewed.test.tsx` and `RecordRecentlyViewed.test.tsx` stay byte-for-byte; only `vi.mock` blocks and new tests are added.
- No new dependency. No schema change. No awaited database read on any server-rendered path.
- Never commit to `main`; commit on `feat/yl-5a-recent-sync` only.
- This worktree's server runs on port **3105** in every command (other worktrees run servers at the same time), never 3100. `npm run visual:behavior -- <url>` hands the URL only to `spa-nav.mjs` (see `scripts/visual/README.md`), so the behavior checks are run as `node scripts/visual/behavior.mjs <url> && node scripts/visual/spa-nav.mjs <url>`.

## Review Focus

1. **Session still resolving, or the session lookup failed** — neither store is written and the row renders nothing; a signed-in visit must not land in local storage just because the lookup was slow or errored. (Tasks 2 and 3.)
2. **Detail page, then home within React Query's 10 s `staleTime`** — the row must include the title just opened, not a cached list. (Task 2: invalidation test.)
3. **Two accounts in one browser** — account B must never be shown account A's cached server list. (Task 3: query key carries the user id.)
4. **The action or the database fails** — no unhandled rejection on the detail page, no local-storage fallback, and the home page keeps rendering with no row. (Tasks 2 and 3.)
5. **A hand-crafted payload posted to the action** — it is a public endpoint; a malformed summary is rejected before any database call, and a stored row with bad JSON is filtered out on read instead of breaking the row. (Task 1.)

---

### Task 1: Server actions `recordRecentView` / `getRecentViews`

**Files:**
- Modify: `src/lib/recent.ts` (line 49: `function isRecentItem` becomes `export function isRecentItem`; add the constant below)
- Create: `src/lib/actions/recentViews.ts`
- Test: `src/lib/actions/recentViews.test.ts`, `src/lib/recent.test.ts` (append only)

**Interfaces:**
- Consumes: `currentUserId(): Promise<string | null>`; Prisma `db.recentView` with compound unique `userId_mediaType_tmdbId`; `pickSummary`, `RECENT_MAX`.
- Produces:
  - `export function isRecentItem(value: unknown): value is RecentItem` (body unchanged)
  - `export const RECENT_VIEWS_QUERY_KEY = ["recentViews"] as const` in `src/lib/recent.ts`
  - `recordRecentView`, `getRecentViews` as in Global Constraints.

- [ ] **Step 1: Write the failing tests.** Follow `src/lib/actions/favorites.test.ts` for structure: `vi.hoisted` mocks, `vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }))`, `vi.mock("@/lib/db", ...)` exposing `recentView: { upsert, findMany, deleteMany }`, `vi.useFakeTimers()` + `vi.setSystemTime("2026-12-02T10:00:00.000Z")`. Fixture `media()` as in `recent.test.ts` (overview `"An overview."`, five genres for the cap test).

  `describe("recordRecentView")`:
  - `"returns { error: unauthenticated } when signed out, without touching the db"` — `currentUserId` resolves `null`; result `toEqual({ error: "unauthenticated" })`; `upsert` not called.
  - `"upserts on the userId/mediaType/tmdbId key with the picked summary and the current time"` — `findMany` resolves `[]`; `upsert` called with exactly
    ```ts
    {
      where: { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 42 } },
      create: { userId: "user1", mediaType: "movie", tmdbId: 42, summary: pickSummary(input), viewedAt: new Date("2026-12-02T10:00:00.000Z") },
      update: { summary: pickSummary(input), viewedAt: new Date("2026-12-02T10:00:00.000Z") },
    }
    ```
    and the result is `{ ok: true }`. The stored summary has `overview: ""` and three genres.
  - `"drops fields that are not part of MediaSummary"` — input carries an extra `runtime: 120`; `upsert.mock.calls[0][0].create.summary` has no `runtime` key.
  - `"trims to the newest RECENT_MAX rows"` — `findMany` resolves `[{ id: "old1" }, { id: "old2" }]`; `findMany` called with `{ where: { userId: "user1" }, orderBy: { viewedAt: "desc" }, skip: RECENT_MAX, select: { id: true } }`; `deleteMany` called with `{ where: { id: { in: ["old1", "old2"] } } }`.
  - `"does not delete when the user has RECENT_MAX rows or fewer"` — `findMany` resolves `[]`; `deleteMany` not called.
  - `it.each` `"rejects a malformed summary without touching the db"` — `{ ...media(), mediaType: "person" }`, `{ ...media(), id: -1 }`, `{ ...media(), id: 1.5 }`, `{ ...media(), title: "" }`, `{ ...media(), genres: "Action" }`, `null`: each `rejects.toThrow()`; `upsert` not called.

  `describe("getRecentViews")`:
  - `"returns [] when signed out, without touching the db"`.
  - `"returns the user's rows newest first as RecentItems"` — `findMany` resolves two rows `{ summary: pickSummary(media({ id: 2 })), viewedAt: new Date("2026-12-02T09:00:00.000Z") }` and `{ ... id: 1, viewedAt: new Date("2026-12-01T09:00:00.000Z") }`; `findMany` called with `{ where: { userId: "user1" }, orderBy: { viewedAt: "desc" }, take: RECENT_MAX }`; result `toEqual([{ ...pickSummary(media({ id: 2 })), viewedAt: "2026-12-02T09:00:00.000Z" }, { ...pickSummary(media({ id: 1 })), viewedAt: "2026-12-01T09:00:00.000Z" }])`.
  - `it.each` `"filters out a row whose stored JSON is not a MediaSummary"` — one good row plus a row whose `summary` is `null`, `"text"`, `[]`, `{}`, or `{ ...pickSummary(media()), mediaType: "person" }`; result has length 1 and is the good row.

  Append to `src/lib/recent.test.ts`: `describe("isRecentItem")` — `"accepts a well-formed item"` (`isRecentItem(item())` is `true`) and `"rejects an item without viewedAt"` (`isRecentItem(media())` is `false`).

- [ ] **Step 2: Run to verify they fail**

  Run: `npm test -- --run src/lib/actions/recentViews.test.ts src/lib/recent.test.ts`
  Expected: FAIL — cannot resolve `@/lib/actions/recentViews`; `isRecentItem` is not exported.

- [ ] **Step 3: Implement.**
  - `src/lib/recent.ts`: export `isRecentItem`; add `RECENT_VIEWS_QUERY_KEY`. Nothing else changes.
  - `src/lib/actions/recentViews.ts`, `"use server"`. Order of operations in `recordRecentView`, same as `toggleFavorite`: zod `parse` (throws), then `currentUserId()`, then `pickSummary(parsed)`, `upsert`, trim. The zod schema mirrors `isRecentItem` minus `viewedAt`: `mediaType: z.enum(["movie", "tv"])`, `id: z.number().int().positive()`, `title: z.string().min(1)`, `overview: z.string()`, `posterPath`/`backdropPath: z.string().nullable()`, `releaseDate: z.string()`, `rating: z.number()`, `genres: z.array(z.string())`. `viewedAt` is always `new Date()` on the server; the client never supplies it.
  - `summary` needs a cast to `Prisma.InputJsonValue` on write (an interface is not assignable to Prisma's JSON input type).
  - `getRecentViews` maps each row to `{ ...(row.summary as object), viewedAt: row.viewedAt.toISOString() }` and filters with `isRecentItem`. Guard the spread so a non-object `summary` yields a value `isRecentItem` rejects.
  - The upsert and the trim are two statements, not a transaction. Leave this comment on the trim: `// ponytail: not transactional; two concurrent views can leave 13 rows until the next write. getRecentViews takes RECENT_MAX, so it never shows.`

- [ ] **Step 4: Run to verify they pass**

  Run: `npm test -- --run src/lib/actions/recentViews.test.ts src/lib/recent.test.ts && npx tsc --noEmit`
  Expected: all tests PASS; tsc prints nothing.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/recent.ts src/lib/recent.test.ts src/lib/actions/recentViews.ts src/lib/actions/recentViews.test.ts
  git commit -m "feat(recent): recordRecentView and getRecentViews server actions"
  ```

---

### Task 2: `RecordRecentlyViewed` session branch

**Files:**
- Modify: `src/features/media/RecordRecentlyViewed.tsx`
- Test: `src/features/media/RecordRecentlyViewed.test.tsx`

**Interfaces:**
- Consumes: `useCurrentUser(): { user: User | null | undefined; isLoading: boolean; error: Error | null }` (`user` is `null` when signed out, `undefined` while loading); `recordRecentView`; `RECENT_VIEWS_QUERY_KEY`; `pickSummary`; `recordRecent`.
- Produces: props unchanged (`{ media: MediaSummary }`), still renders `null`. After a successful server write it calls `queryClient.invalidateQueries({ queryKey: RECENT_VIEWS_QUERY_KEY })`.

Behaviour table (the keyed effect's dependencies become `key`, `isLoading`, `Boolean(error)`, `user?.id`, `queryClient`):

| Session state | Local storage | Server action |
|---|---|---|
| `isLoading` true | no write | not called |
| `error` set | no write | not called |
| `user` null | `recordRecent(latest.current)`, as today | not called |
| `user` set | **no write** | `recordRecentView(pickSummary(latest.current))`, then invalidate |

The action's result is ignored: a rejection or an `{ error: "unauthenticated" }` answer is swallowed (`.catch(() => {})`) and never falls back to local storage.

- [ ] **Step 1: Add the mocks, leaving the five existing tests untouched.** At the top of the test file:
  - `vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: mockUseCurrentUser }))`
  - `vi.mock("@/lib/actions/recentViews", () => ({ recordRecentView: mockRecordRecentView }))`
  - a partial mock of `@tanstack/react-query` replacing only `useQueryClient` with `() => mockQueryClient`, where `mockQueryClient = { invalidateQueries: vi.fn() }` is one hoisted object (a fresh object per call would retrigger the effect and break the existing "does not re-record" test).
  - `beforeEach`: `vi.clearAllMocks()`; `mockUseCurrentUser.mockReturnValue({ user: null, isLoading: false, error: null })`; `mockRecordRecentView.mockResolvedValue({ ok: true })`.

- [ ] **Step 2: Write the failing tests** in a new `describe("RecordRecentlyViewed — session")`:
  - `"signed out: writes local storage and never calls the action"` — after render `readRecent().map((r) => r.id)` is `[7]`; `mockRecordRecentView` not called.
  - `"signed in: calls the action with the picked summary and writes nothing locally"` — `user: { id: "user1" }`; `mockRecordRecentView` called once with `pickSummary(media({ id: 7 }))`; `window.localStorage.getItem(RECENT_KEY)` is `null`.
  - `"signed in: leaves existing local entries untouched"` — seed `RECENT_KEY` with one item JSON; after render the stored string is identical.
  - `"signed in: invalidates the recent-views query once the action resolves"` — `await waitFor(() => expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["recentViews"] }))`.
  - `"signed in: does not call the action again on a re-render with the same media"` — rerender with a new equal object; called once.
  - `"signed in: a rejected action neither throws nor falls back to local storage"` — `mockRecordRecentView.mockRejectedValue(new Error("db"))`; render does not throw; after `await Promise.resolve()` local storage is still `null` and `invalidateQueries` was not called.
  - `"while the session is loading: writes nowhere, then records once it resolves signed out"` — first `{ user: undefined, isLoading: true, error: null }`: `readRecent()` is `[]`, action not called; switch the mock to signed out and `rerender`: `readRecent()` has length 1.
  - `"when the session lookup fails: writes nowhere"` — `{ user: undefined, isLoading: false, error: new Error("x") }`: `readRecent()` is `[]`, action not called.

- [ ] **Step 3: Run to verify they fail**

  Run: `npm test -- --run src/features/media/RecordRecentlyViewed.test.tsx`
  Expected: the five original tests PASS; the signed-in, loading and error tests FAIL.

- [ ] **Step 4: Implement** per the behaviour table. Keep the existing ref + deps-less effect and its declaration order. Update the doc comment to describe the two stores.

- [ ] **Step 5: Run to verify they pass**

  Run: `npm test -- --run src/features/media/RecordRecentlyViewed.test.tsx && npm run lint`
  Expected: 13 tests PASS; lint clean (watch `react-hooks/exhaustive-deps` and `react-hooks/refs`).

- [ ] **Step 6: Commit**

  ```bash
  git add src/features/media/RecordRecentlyViewed.tsx src/features/media/RecordRecentlyViewed.test.tsx
  git commit -m "feat(recent): record views on the account when signed in"
  ```

---

### Task 3: `RecentlyViewed` session branch

**Files:**
- Modify: `src/features/media/RecentlyViewed.tsx`
- Test: `src/features/media/RecentlyViewed.test.tsx`

**Interfaces:**
- Consumes: `useCurrentUser`, `getRecentViews`, `RECENT_VIEWS_QUERY_KEY`, `readRecent`, `useIsHydrated`.
- Produces: no props, markup unchanged. Server list query: `queryKey: [...RECENT_VIEWS_QUERY_KEY, user.id]`, `queryFn: () => getRecentViews()`, `enabled: Boolean(user)`.

Rules: `items` is the query's `data ?? []` when `user` is set, otherwise the lazily-read local list (keep the `useState(() => readRecent())` initializer and the reason for it in the comment). Return `null` when `!isHydrated`, when the session `isLoading`, when the session lookup errored, or when `items.length === 0`. A signed-in user is never shown the local list, including while the server list is loading or after it failed. The JSX below the guard does not change by a character.

- [ ] **Step 1: Add the mocks, leaving the six existing tests untouched:** `vi.mock("@/hooks/useCurrentUser", ...)` and `vi.mock("@/lib/actions/recentViews", () => ({ getRecentViews: mockGetRecentViews }))`; `beforeEach` sets signed out and `mockGetRecentViews.mockResolvedValue([])`, and clears local storage.

- [ ] **Step 2: Write the failing tests** in `describe("RecentlyViewed — session")`:
  - `"signed out: never calls the server action"` — seeded local item renders; `mockGetRecentViews` not called.
  - `"signed in: renders the server list"` — `user: { id: "user1" }`, action resolves `[item({ id: 1, title: "From Server" })]`; `await screen.findByRole("link", { name: /From Server/ })` has `href` `/movies/1`; heading "Recently Viewed" present.
  - `"signed in: ignores local storage entries"` — seed local `item({ id: 9, title: "Local Only" })`, action resolves one server item; after the server item appears, `screen.queryByText("Local Only")` is not in the document.
  - `"signed in: renders nothing when the account has no views, even with local entries"` — seed local, action resolves `[]`; `await waitFor(() => expect(mockGetRecentViews).toHaveBeenCalled())`; container is empty.
  - `"signed in: shows at most RECENT_DISPLAY cards"` — action resolves 12 items; `await screen.findByText("Title 1")`; `getAllByRole("link")` has length 4.
  - `"signed in: renders nothing when the server list fails"` — action rejects; after `waitFor` on the call, container is empty.
  - `"renders nothing while the session is loading, even with local entries"` — `{ user: undefined, isLoading: true, error: null }` + seeded local; container empty.
  - `"keys the server list by user id"` — render with one shared `QueryClient` as `user1` (resolves "A's Movie"), then rerender as `{ id: "user2" }` with the action resolving `[]`; `await waitFor(() => expect(screen.queryByText("A's Movie")).not.toBeInTheDocument())` and `mockGetRecentViews` called twice.

- [ ] **Step 3: Run to verify they fail**

  Run: `npm test -- --run src/features/media/RecentlyViewed.test.tsx`
  Expected: the six original tests PASS; the signed-in and loading tests FAIL.

- [ ] **Step 4: Implement** per the rules above.

- [ ] **Step 5: Run to verify they pass**

  Run: `npm test -- --run src/features/media && npm run lint && npx tsc --noEmit`
  Expected: all PASS (14 in `RecentlyViewed.test.tsx`), lint and tsc clean.

- [ ] **Step 6: Commit**

  ```bash
  git add src/features/media/RecentlyViewed.tsx src/features/media/RecentlyViewed.test.tsx
  git commit -m "feat(recent): show the account's recently viewed row when signed in"
  ```

---

### Task 4: Signed-in behavior check

**Files:**
- Create: `scripts/visual/signed-in/recent.mjs`

**Interfaces:**
- Consumes: the runner `scripts/visual/signed-in.mjs` (sub-project 1) — default export `async function ({ page, base, test })`, `page` already signed in as the seeded user; `test(name, fn)` or `test(name, viewport, fn)`, where `fn` receives that shared signed-in `page`. Do not edit the runner.

- [ ] **Step 1: Write the script.** One check, named `"recently viewed syncs to the account and leaves local storage alone"`:
  1. `page.goto(base + "/")`, then `page.evaluate` sets `ww:recent:v1` to a one-item array: a valid `RecentItem` for movie id `1`, title `"Local Only Sentinel"`, `viewedAt` `"2026-01-01T00:00:00.000Z"`. Keep the exact string as `before`.
  2. `page.goto(base + "/movies/969681", { waitUntil: "networkidle" })`; read the page's `h1` text as `title`.
  3. `page.goto(base + "/", { waitUntil: "networkidle" })`.
  4. Assert, with a 10 s timeout: a heading "Recently Viewed" is visible; the first link in the grid that follows it has `aria-label` equal to `title` and `href` ending `/movies/969681`.
  5. Assert no element with text "Local Only Sentinel" exists on the page.
  6. Assert `localStorage.getItem("ww:recent:v1") === before`.
  7. Cleanup: `localStorage.removeItem("ww:recent:v1")`.

  The check must pass on a repeat run (the seeded user's row from the last run is upserted, so the title is first again). Failures `throw new Error(...)` with the observed value, in the style of `scripts/visual/behavior.mjs`.

- [ ] **Step 2: Run it**

  Run (two terminals): `npm run build && PORT=3105 npm run start`, then `npm run visual:signed-in -- http://localhost:3105`
  Expected: the `recent` check reports pass and the runner exits 0. Run it a second time: still passes.

- [ ] **Step 3: Prove it can fail.** Temporarily make `RecordRecentlyViewed` call `recordRecent` in the signed-in branch too, rebuild, re-run: step 6 must fail. Revert (`git checkout src/features/media/RecordRecentlyViewed.tsx`).

- [ ] **Step 4: Commit**

  ```bash
  git add scripts/visual/signed-in/recent.mjs
  git commit -m "test(recent): signed-in behavior check for synced recently viewed"
  ```

---

### Task 5: Final verification

**Files:** none changed. Any failure is fixed in the task that owns the code, then this task restarts.

- [ ] **Step 1:** `npm run lint` — no errors or warnings.
- [ ] **Step 2:** `npx tsc --noEmit` — no output.
- [ ] **Step 3:** `npm test -- --run` — every file passes, including the untouched original assertions in the three recent test files.
- [ ] **Step 4:** `npm run build` — succeeds; `/` is still listed as dynamic (`ƒ`).
- [ ] **Step 5:** With `PORT=3105 npm run start` running: `node scripts/visual/behavior.mjs http://localhost:3105 && node scripts/visual/spa-nav.mjs http://localhost:3105` — all checks pass, including status-code checks 33 and 34.
- [ ] **Step 6:** Signed-out pixels: `npm run visual:shoot -- scripts/visual/out/yl-5a http://localhost:3105`, then `npm run visual:diff -- scripts/visual/baseline scripts/visual/out/yl-5a scripts/visual/out/yl-5a-report` — zero differing screenshots. Do not re-baseline; a diff is a bug in this branch.
- [ ] **Step 7:** `npm run visual:signed-in -- http://localhost:3105` — the `recent` check passes.
- [ ] **Step 8:** `git diff --name-only program/your-library...HEAD` lists only the nine files named in Global Constraints (`recent.ts` and its test, the action and its test, the two components and their tests, `recent.mjs`). Anything else is reverted.
- [ ] **Step 9:** `git status` is clean. Report the branch as ready to merge into `program/your-library`; do not merge or push.

## Self-Review

Spec 5a maps to tasks: upsert and keep newest 12 (1); signed-in write on the account only (2); server list in the row (3); signed out unchanged (original tests untouched, pixel diff in 5); no merge (2, 3, 4); rules stay in `recent.ts` (1). Each Review Focus line has a named test in its owning task. `RECENT_VIEWS_QUERY_KEY`, `isRecentItem`, `recordRecentView` and `getRecentViews` are spelled the same throughout.
