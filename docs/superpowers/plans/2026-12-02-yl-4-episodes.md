# Your Library 4 — Episode Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in user can mark episodes watched on season and episode pages, see per-season and per-show progress, and pick up the next aired episode from a "Continue Watching" home row.

**Architecture:** `src/lib/actions/episodes.ts` is the only code that touches the `EpisodeWatch` table. Every page control is a client component reading one shared React Query cache (`useEpisodeWatches(showId)`), enabled only after hydration and only with a session, so the server render of season, episode and series pages is unchanged and makes no database read. `ContinueWatching` is the one server-side reader: it sits on the already `force-dynamic` home page, asks the action for the last watch per show, and resolves "next" with a pure function over real TMDB episode lists.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5.9, Prisma 6 (Postgres/Neon), NextAuth v4 (the client session gate is `useCurrentUser()` from `src/hooks/useCurrentUser.ts`; never `useSession`), TanStack React Query 5, Zod 4, HeroUI v3, Vitest + RTL, Playwright harness. No new npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-your-library-design.md` — "4. Episode tracking", "Shared rules for every new server action", "Anti-goals", and the binding "Interface contract".

## Global Constraints

- Work only in `"/Users/moshehaby/Projects/Next JS/watch-wave/.worktrees/yl-4-episodes"` on branch `feat/yl-4-episodes` (cut from `program/your-library` after sub-project 1 merged). The path contains a space: always quote it. Never commit to `main` or `program/your-library`.
- Already provided by sub-project 1: Prisma model `EpisodeWatch` (`userId`, `showId`, `seasonNumber`, `episodeNumber`, `watchedAt`; unique on the first four); `currentUserId(): Promise<string | null>` in `src/lib/auth/currentUserId.ts`; `Unauthenticated` from `@/lib/types`; the `null` placeholder `src/features/series/ContinueWatching.tsx`, already mounted in `src/app/page.tsx` above `<TrendingRow />` inside `<Suspense fallback={null}>`; the runner `scripts/visual/signed-in.mjs` (`npm run visual:signed-in -- [baseUrl]`).
- **May touch:** `src/lib/actions/episodes.ts` + test; `src/features/series/{EpisodeCard,EpisodeList,SeasonView,EpisodeView,ContinueWatching}.tsx` and their tests; new files under `src/features/series/`; one mounted line in `SeriesDetailsView.tsx` outside the hero; `scripts/visual/signed-in/episodes.mjs`.
- **Never edit:** `CLAUDE.md`, `prisma/schema.prisma`, `src/app/paths.ts`, `src/app/page.tsx`, either detail view's hero markup, `NavbarAuthAvatar.tsx`, `package.json`, `scripts/visual/{shoot,behavior,signed-in}.mjs`, `src/lib/actions/index.ts` (shared barrel — import from `@/lib/actions/episodes` directly).
- **No `loading.tsx` anywhere.** No awaited database read in `SeasonView`, `EpisodeView` or `SeriesDetailsView`; their required-data TMDB awaits stay exactly as they are.
- **Signed-out output is pixel-identical to today.** Every new control renders `null` until hydrated, authenticated and its query has resolved; wrappers added to existing markup must not change layout.
- Only episodes with `episodeNumber >= 1` in seasons with `seasonNumber >= 1` are trackable. Episode marks never touch watchlist/watched status.
- Hrefs come from `paths.*()`. `Heading` is used only with `as="h2"`.
- **HeroUI v3:** before writing any HeroUI JSX, load the `heroui-react` skill and read that component's docs through the heroui-react MCP tools (`list_components`, `get_component_docs`). Never write HeroUI API from memory. If a HeroUI component cannot render in jsdom, stub `@heroui/react` in that test as `src/features/common/Lightbox.test.tsx` does.
- Exact copy: `Continue Watching`; `S2 · E5` (U+00B7, one space each side); `{n} of {m} watched`; `Mark season watched`; `Mark season unwatched`; `Mark as watched`; `Watched`; `{n} of {total} episodes watched`.
- Secrets and test credentials never appear in commands, commits or logs (inspect `.env` / `.env.e2e` by key name only).
- This worktree's server runs on port **3104** in every command (other worktrees run servers at the same time), never 3100. `npm run visual:behavior -- <url>` hands the URL only to `spa-nav.mjs` (see `scripts/visual/README.md`), so the behavior checks are run as `node scripts/visual/behavior.mjs <url> && node scripts/visual/spa-nav.mjs <url>`.
- End of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`, all green. Stage explicit paths only. Never `git reset`, `git rebase` or `git commit --amend`. Every commit message ends with:
  ```
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_016vgTnbjz6auWY9xx7pu6Su
  ```

## Review Focus

Each line is pinned by the named test in the task shown.

1. **The session expires while a season page is open** — the checkbox flips back instead of staying optimistically checked. Task 3, `rolls back when the action answers unauthenticated`.
2. **A season that is still airing** — "Mark season watched" marks only aired episodes, so the show is still in Continue Watching when the next one airs. Task 4, `marks only aired episodes`.
3. **TMDB removed or renumbered the last-watched episode** — "next" is found by number comparison, not list position. Task 2, `works when the last watched episode is no longer in the list`.
4. **One tracked show 404s on TMDB** — only that card disappears. Task 6, `drops only the show whose TMDB fetch fails`.
5. **Specials** — season 0 and episode 0 show no controls and the actions refuse them. Task 1, `rejects season 0 and episode 0`; Task 4, `renders nothing for season 0`.

## File map

| Path | Responsibility | Task |
|---|---|---|
| `src/lib/actions/episodes.ts`, `episodes.test.ts` | the four contract actions | 1 |
| `src/features/series/nextEpisode.ts`, `.test.ts` | pure "next episode" rule, `isAired`, `todayIso` | 2 |
| `src/features/series/useEpisodeWatches.ts`, `.test.tsx` | shared client cache, optimistic mutations | 3 |
| `src/features/series/EpisodeWatchToggle.tsx`, `SeasonProgress.tsx` + tests; `EpisodeCard.tsx`, `SeasonView.tsx`, `EpisodeList.test.tsx` | season page | 4 |
| `src/features/series/SeriesProgress.tsx` + test; `EpisodeView.tsx`, `EpisodeView.test.tsx`, `SeriesDetailsView.tsx` | episode toggle, series line | 5 |
| `src/features/series/ContinueWatching.tsx`, `.test.tsx` | home row | 6 |
| `scripts/visual/signed-in/episodes.mjs` | signed-in behavior checks | 7 |

---

### Task 1: Server actions

**Files:**
- Create: `src/lib/actions/episodes.ts`, `src/lib/actions/episodes.test.ts`

**Interfaces:**
- Consumes: `currentUserId()`; `db` from `@/lib/db` (`db.episodeWatch`); `Unauthenticated`.
- Produces (exact contract signatures):
  - `setEpisodeWatched(input: { showId: number; seasonNumber: number; episodeNumber: number; watched: boolean }): Promise<{ watched: boolean } | Unauthenticated>`
  - `setSeasonWatched(input: { showId: number; seasonNumber: number; episodeNumbers: number[]; watched: boolean }): Promise<{ count: number } | Unauthenticated>`
  - `getWatchedEpisodes(showId: number): Promise<{ seasonNumber: number; episodeNumber: number }[]>`
  - `getLastWatchedPerShow(limit: number): Promise<{ showId: number; seasonNumber: number; episodeNumber: number; watchedAt: Date }[]>`

- [ ] **Step 1: Confirm the starting state**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave/.worktrees/yl-4-episodes"
git branch --show-current                                   # feat/yl-4-episodes
[ -d node_modules ] || npm install
[ -d scripts/visual/node_modules ] || (cd scripts/visual && npm install)   # the harness has its own package.json
npx prisma generate
grep -c "model EpisodeWatch" prisma/schema.prisma           # 1
ls src/lib/auth/currentUserId.ts src/features/series/ContinueWatching.tsx scripts/visual/signed-in.mjs
npm test -- --run                                           # all pass
```

If any line fails, stop and report: sub-project 1 is not in this branch.

- [ ] **Step 2: Write the failing tests**

Scaffold as `favorites.test.ts` does, but mock `@/lib/auth/currentUserId` (`mockUserId`) instead of `next-auth`, and `@/lib/db` as `{ default: { episodeWatch: { createMany, deleteMany, findMany } } }`.

```ts
const ep = { showId: 1399, seasonNumber: 1, episodeNumber: 2 };
const t1 = new Date("2026-11-01T10:00:00Z"), t2 = new Date("2026-11-02T10:00:00Z");
const row = (showId: number, s: number, e: number, watchedAt: Date) =>
  ({ showId, seasonNumber: s, episodeNumber: e, watchedAt });

// setEpisodeWatched
it("marks with one createMany that skips duplicates", async () => {
  mockUserId.mockResolvedValue("u1");
  expect(await setEpisodeWatched({ ...ep, watched: true })).toEqual({ watched: true });
  expect(createMany).toHaveBeenCalledWith({
    data: [{ userId: "u1", ...ep, watchedAt: expect.any(Date) }], skipDuplicates: true,
  });
});
it("unmarks with deleteMany scoped to the user", async () => {
  expect(await setEpisodeWatched({ ...ep, watched: false })).toEqual({ watched: false });
  expect(deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", ...ep } });
});
it("rejects season 0 and episode 0", async () => {
  await expect(setEpisodeWatched({ ...ep, seasonNumber: 0, watched: true })).rejects.toThrow();
  await expect(setEpisodeWatched({ ...ep, episodeNumber: 0, watched: true })).rejects.toThrow();
  await expect(setSeasonWatched({ showId: 1399, seasonNumber: 0, episodeNumbers: [1], watched: true })).rejects.toThrow();
  await expect(setSeasonWatched({ showId: 1399, seasonNumber: 1, episodeNumbers: [0], watched: true })).rejects.toThrow();
});

// setSeasonWatched
it("marks every episode in ONE createMany sharing one timestamp", async () => {
  createMany.mockResolvedValue({ count: 2 });
  expect(await setSeasonWatched({ showId: 1399, seasonNumber: 1, episodeNumbers: [1, 2, 3], watched: true }))
    .toEqual({ count: 2 });                        // the db's count, not the input length
  expect(createMany).toHaveBeenCalledTimes(1);
  const { data, skipDuplicates } = createMany.mock.calls[0][0];
  expect(skipDuplicates).toBe(true);
  expect(data.map((r: { episodeNumber: number }) => r.episodeNumber)).toEqual([1, 2, 3]);
  expect(new Set(data.map((r: { watchedAt: Date }) => r.watchedAt.getTime())).size).toBe(1);
});
it("unmarks in ONE deleteMany", async () => {
  deleteMany.mockResolvedValue({ count: 3 });
  expect(await setSeasonWatched({ showId: 1399, seasonNumber: 1, episodeNumbers: [1, 2, 3], watched: false }))
    .toEqual({ count: 3 });
  expect(deleteMany).toHaveBeenCalledTimes(1);
  expect(deleteMany).toHaveBeenCalledWith({
    where: { userId: "u1", showId: 1399, seasonNumber: 1, episodeNumber: { in: [1, 2, 3] } },
  });
});

// getWatchedEpisodes
it("selects season and episode for this user and show, in order", async () => {
  findMany.mockResolvedValue([{ seasonNumber: 1, episodeNumber: 1 }]);
  expect(await getWatchedEpisodes(1399)).toEqual([{ seasonNumber: 1, episodeNumber: 1 }]);
  expect(findMany).toHaveBeenCalledWith({
    where: { userId: "u1", showId: 1399 },
    select: { seasonNumber: true, episodeNumber: true },
    orderBy: [{ seasonNumber: "asc" }, { episodeNumber: "asc" }],
  });
});

// getLastWatchedPerShow
it("returns one row per show, most recent first, whatever order the db returns", async () => {
  findMany.mockResolvedValue([row(1, 1, 1, t1), row(2, 1, 1, t2), row(1, 1, 2, t2), row(2, 1, 4, t1)]);
  expect(await getLastWatchedPerShow(6)).toEqual([row(1, 1, 2, t2), row(2, 1, 1, t2)]);
});
it("breaks a timestamp tie by highest season, then highest episode", async () => {
  findMany.mockResolvedValue([row(1, 1, 9, t1), row(1, 2, 3, t1), row(1, 2, 1, t1), row(1, 1, 10, t1)]);
  expect(await getLastWatchedPerShow(6)).toEqual([row(1, 2, 3, t1)]);
});
```

Plus, one `it` each:
- all four functions, signed out (`mockUserId` → `null`): mutations answer `{ error: "unauthenticated" }`, reads answer `[]`, and no `db` mock is called;
- `setSeasonWatched` with `episodeNumbers: []` answers `{ count: 0 }` without touching the db; with 501 numbers it rejects;
- `getWatchedEpisodes(0 | -1 | 1.5 | NaN)` answers `[]` without touching the db;
- `getLastWatchedPerShow`: three shows with `limit` 2 → length 2; `limit` 0 → `[]`.

- [ ] **Step 3: Run** `npm test -- --run src/lib/actions/episodes.test.ts` — Expected: FAIL, cannot resolve `@/lib/actions/episodes`.

- [ ] **Step 4: Implement `episodes.ts`** (`"use server"`)

Zod: `showId`, `seasonNumber`, `episodeNumber` are `z.number().int().min(1)`; `episodeNumbers` is `z.array(z.number().int().min(1)).max(500)`. Parse before the session check, as `toggleFavorite` does. Mutations write an explicit `watchedAt` (one `new Date()` per call). `getLastWatchedPerShow` reads `findMany({ where: { userId }, select: { showId, seasonNumber, episodeNumber, watchedAt } })` and sorts in JS — `watchedAt` desc, `seasonNumber` desc, `episodeNumber` desc, `showId` asc — then keeps the first row per show and slices to `limit`. Leave this comment on it:

```ts
// ponytail: reads every EpisodeWatch row of the user and reduces in JS (Prisma's
// `distinct` does the same in memory). Move to a DISTINCT ON raw query if one
// account ever holds tens of thousands of rows.
```

- [ ] **Step 5: Run** the same command — Expected: PASS. Then the end-of-task check.

- [ ] **Step 6: Commit**

```bash
git add src/lib/actions/episodes.ts src/lib/actions/episodes.test.ts
git commit -m "feat(episodes): server actions for episode watch state"
```

---

### Task 2: Pure "next episode" rule

**Files:**
- Create: `src/features/series/nextEpisode.ts`, `src/features/series/nextEpisode.test.ts`

**Interfaces:**
- Produces:
  - `interface EpisodeRef { seasonNumber: number; episodeNumber: number }`
  - `type AirableEpisode = Pick<Episode, "episodeNumber" | "airDate">`
  - `todayIso(now?: Date): string` — UTC `YYYY-MM-DD`
  - `isAired(airDate: string | null, today: string): boolean` — non-null and `airDate <= today`
  - `nextSeasonWithEpisodes(seasons: Pick<Season, "seasonNumber" | "episodeCount">[], after: number): number | null` — smallest `seasonNumber > Math.max(after, 0)` with `episodeCount > 0`
  - `nextEpisodeToWatch(last: EpisodeRef, seasons: { seasonNumber: number; episodes: AirableEpisode[] }[], today: string): EpisodeRef | null`

- [ ] **Step 1: Write the failing tests**

```ts
const TODAY = "2026-12-02";
const eps = (...n: number[]) => n.map((episodeNumber) => ({ episodeNumber, airDate: "2020-01-01" }));
const s = (seasonNumber: number, episodes: AirableEpisode[]) => ({ seasonNumber, episodes });
const last = { seasonNumber: 1, episodeNumber: 2 };

it("treats an episode airing today as aired; a future or missing date as not", () => {
  expect(isAired("2026-12-02", TODAY)).toBe(true);
  expect(isAired("2026-12-03", TODAY)).toBe(false);
  expect(isAired(null, TODAY)).toBe(false);
  expect(todayIso(new Date("2026-12-02T23:59:59Z"))).toBe("2026-12-02");
});
it("nextSeasonWithEpisodes skips empty seasons, ignores list order, never returns season 0", () => {
  const seasons = [{ seasonNumber: 0, episodeCount: 5 }, { seasonNumber: 3, episodeCount: 8 },
                   { seasonNumber: 2, episodeCount: 0 }, { seasonNumber: 1, episodeCount: 10 }];
  expect(nextSeasonWithEpisodes(seasons, 1)).toBe(3);
  expect(nextSeasonWithEpisodes(seasons, -1)).toBe(1);
  expect(nextSeasonWithEpisodes(seasons, 3)).toBeNull();
});
it("returns the next episode of the same season", () =>
  expect(nextEpisodeToWatch(last, [s(1, eps(1, 2, 3))], TODAY)).toEqual({ seasonNumber: 1, episodeNumber: 3 }));
it("follows the real list across a numbering gap", () =>
  expect(nextEpisodeToWatch(last, [s(1, eps(1, 2, 4))], TODAY)).toEqual({ seasonNumber: 1, episodeNumber: 4 }));
it("works when the last watched episode is no longer in the list", () =>
  expect(nextEpisodeToWatch(last, [s(1, eps(1, 3))], TODAY)).toEqual({ seasonNumber: 1, episodeNumber: 3 }));
it("skips episodes with no air date or a future one", () =>
  expect(nextEpisodeToWatch(last, [s(1, [...eps(1, 2), { episodeNumber: 3, airDate: null },
    { episodeNumber: 4, airDate: "2027-01-01" }, { episodeNumber: 5, airDate: "2026-12-02" }])], TODAY))
    .toEqual({ seasonNumber: 1, episodeNumber: 5 }));
it("rolls to the first aired episode (>= 1) of the next season supplied", () =>
  expect(nextEpisodeToWatch(last, [s(3, eps(0, 1, 2)), s(1, eps(1, 2))], TODAY))
    .toEqual({ seasonNumber: 3, episodeNumber: 1 }));
it("ignores season 0 and earlier seasons", () =>
  expect(nextEpisodeToWatch({ seasonNumber: 2, episodeNumber: 1 },
    [s(0, eps(1, 2)), s(1, eps(1, 2, 3)), s(2, eps(1))], TODAY)).toBeNull());
it("returns null when nothing aired is left", () => {
  expect(nextEpisodeToWatch(last, [s(1, eps(1, 2))], TODAY)).toBeNull();
  expect(nextEpisodeToWatch(last, [s(1, eps(1, 2)), s(2, [{ episodeNumber: 1, airDate: "2027-05-01" }])], TODAY)).toBeNull();
  expect(nextEpisodeToWatch(last, [], TODAY)).toBeNull();
});
```

- [ ] **Step 2: Run** `npm test -- --run src/features/series/nextEpisode.test.ts` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement `nextEpisode.ts`**

```ts
export function nextEpisodeToWatch(last, seasons, today) {
  const candidates = seasons
    .filter((season) => season.seasonNumber > 0)
    .flatMap((season) =>
      season.episodes
        .filter((e) => e.episodeNumber >= 1 && isAired(e.airDate, today))
        .map((e) => ({ seasonNumber: season.seasonNumber, episodeNumber: e.episodeNumber })),
    )
    .filter((c) =>
      c.seasonNumber > last.seasonNumber ||
      (c.seasonNumber === last.seasonNumber && c.episodeNumber > last.episodeNumber))
    .sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber);
  return candidates[0] ?? null;
}
```

"Next" is counted from `last` only; it does not look at which later episodes are already watched (spec: "counted from the user's most recently watched episode").

- [ ] **Step 4: Run** the same command — Expected: PASS. Then the end-of-task check.

- [ ] **Step 5: Commit**

```bash
git add src/features/series/nextEpisode.ts src/features/series/nextEpisode.test.ts
git commit -m "feat(episodes): pure next-episode rule over real episode lists"
```

---

### Task 3: `useEpisodeWatches` client hook

**Files:**
- Create: `src/features/series/useEpisodeWatches.ts`, `src/features/series/useEpisodeWatches.test.tsx`

**Interfaces:**
- Consumes: Task 1 actions; `useCurrentUser()` from `@/hooks/useCurrentUser` (returns `{ user, isLoading, error }`; it already wraps `useIsHydrated`, so `user` is `undefined` until hydrated and `null` when signed out; it shares the `["user"]` query the navbar already runs).
- Produces:
  - `episodeKey(seasonNumber: number, episodeNumber: number): string` → `"1:2"`
  - `useEpisodeWatches(showId: number): { ready: boolean; watched: ReadonlySet<string>; isPending: boolean; setEpisode(seasonNumber: number, episodeNumber: number, watched: boolean): void; setSeason(seasonNumber: number, episodeNumbers: number[], watched: boolean): void }`
  - `ready` is true only when `useCurrentUser().user` is truthy (which implies hydrated and signed in) **and** the query has data. Every consumer renders `null` while it is false.

- [ ] **Step 1: Write the failing tests**

`vi.mock("@/lib/actions/episodes")`, `vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }))`; `renderHook` inside a `QueryClientProvider` (`retry: false`). Signed in means `useCurrentUser` returns `{ user: { id: "u1" }, isLoading: false, error: null }`. `getWatchedEpisodes` answers `[{ seasonNumber: 1, episodeNumber: 2 }]` throughout, so a refetch can never mask a missing rollback.

| Test | Assertions |
|---|---|
| `stays not-ready and never calls the action when signed out` | `useCurrentUser` → `{ user: null, isLoading: false, error: null }`; after 20 ms `ready === false`, `getWatchedEpisodes` not called. Same for `{ user: undefined, isLoading: true, error: null }` |
| `exposes the watched set once the query resolves` | `waitFor(ready === true)`; `getWatchedEpisodes` called with `1399`; `[...watched]` equals `["1:2"]` |
| `marks an episode optimistically, before the action resolves` | `setEpisodeWatched` returns a never-settling promise; after `act(() => setEpisode(1, 3, true))`, `watched.has("1:3")`; action called with `{ showId: 1399, seasonNumber: 1, episodeNumber: 3, watched: true }` |
| `marks and unmarks a whole season optimistically` | `setSeason(1, [1, 2, 3], true)` → all three keys present, `setSeasonWatched` called with `{ showId: 1399, seasonNumber: 1, episodeNumbers: [1, 2, 3], watched: true }`; then `false` → none of the three present |
| `rolls back when the action rejects` | `mockRejectedValue(new Error("db down"))`; `waitFor(isPending === false)`; `watched.has("1:3") === false` |
| `rolls back when the action answers unauthenticated` | `mockResolvedValue({ error: "unauthenticated" })`; same assertions |

- [ ] **Step 2: Run** `npm test -- --run src/features/series/useEpisodeWatches.test.tsx` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement the hook**

One `useQuery` (`queryKey: ["episode-watches", showId]`, `queryFn: () => getWatchedEpisodes(showId)`, `enabled: Boolean(user)` with `const { user } = useCurrentUser()`). Two `useMutation`s, one per action, sharing one optimistic helper on the shape of `FavoriteButton`'s mutation but against the query cache: `onMutate` cancels the query, snapshots it and writes the new list with `queryClient.setQueryData`; `onError`, and a success whose result has `"error"`, restore the snapshot; `onSettled` invalidates the key. No `AuthModal`: these controls never render signed out.

- [ ] **Step 4: Run** the same command — Expected: PASS. Then the end-of-task check.

- [ ] **Step 5: Commit**

```bash
git add src/features/series/useEpisodeWatches.ts src/features/series/useEpisodeWatches.test.tsx
git commit -m "feat(episodes): shared client cache for watched episodes"
```

---

### Task 4: Season page — checkbox, bulk button, progress bar

**Files:**
- Create: `src/features/series/EpisodeWatchToggle.tsx`, `EpisodeWatchToggle.test.tsx`, `SeasonProgress.tsx`, `SeasonProgress.test.tsx`
- Modify: `src/features/series/EpisodeCard.tsx:20-65` (wrap the `<Link>`), `src/features/series/SeasonView.tsx:74-79` (after the overview paragraph), `src/features/series/EpisodeList.test.tsx`

**Interfaces:**
- Consumes: `useEpisodeWatches`, `episodeKey`; `isAired`, `todayIso`, `AirableEpisode`.
- Produces:
  - `EpisodeWatchToggle` — default export, client, props `{ showId: number; seasonNumber: number; episodeNumber: number; variant: "card" | "page" }`.
  - `SeasonProgress` — default export, client, props `{ showId: number; seasonNumber: number; episodes: AirableEpisode[] }`; root carries `data-season-progress`.

- [ ] **Step 1: Read the HeroUI docs.** Load the `heroui-react` skill; call `list_components`, then `get_component_docs` for `Checkbox`, `Button` and whichever progress component the list shows. If v3 ships none, use a native `<progress max={m} value={n}>` with an `aria-label`. No HeroUI JSX before this step.

- [ ] **Step 2: Write the failing tests.** Both component tests `vi.mock("@/features/series/useEpisodeWatches")` and feed a hand-built return value; `SeasonProgress.test.tsx` fixes the date with `vi.useFakeTimers({ toFake: ["Date"] })` + `vi.setSystemTime("2026-12-02T12:00:00Z")` and uses episodes 0–3 aired `2020-01-01` plus episode 4 airing `2027-01-01`.

| File | Test | Assertions |
|---|---|---|
| Toggle | `renders nothing until ready` | `ready: false` → container empty, both variants |
| Toggle | `renders nothing for season 0` | ready, `seasonNumber: 0` → empty; `episodeNumber: 0` → empty |
| Toggle | `card: a checkbox named for the episode` | `getByRole("checkbox", { name: "Mark episode 3 as watched" })` not checked; with `watched` `{"1:3"}` checked |
| Toggle | `card: clicking sets the opposite state` | click → `setEpisode(1, 3, true)`; when checked → `setEpisode(1, 3, false)` |
| Toggle | `page: reads Mark as watched, then Watched` | button `Mark as watched` has `aria-pressed="false"`; with `{"1:3"}` button `Watched` has `aria-pressed="true"` |
| Progress | `renders nothing until ready, for season 0, and with no listed episodes` | container empty in all three |
| Progress | `counts listed episodes only` | watched `{"1:1","1:0"}` → text `1 of 4 watched`; `progressbar` value 1, max 4 |
| Progress | `marks only aired episodes` | click `Mark season watched` → `setSeason(1, [1, 2, 3], true)` |
| Progress | `offers Mark season unwatched once every aired episode is watched` | watched `{"1:1","1:2","1:3"}`; click `Mark season unwatched` → `setSeason(1, [1, 2, 3, 4], false)` |
| Progress | `disables Mark season watched when nothing has aired` | all episodes future → button disabled |

In `EpisodeList.test.tsx` add, at the top, `vi.mock("@/features/series/EpisodeWatchToggle", () => ({ default: () => <input type="checkbox" data-testid="watch-toggle" /> }))` and:

```ts
it("renders the watch toggle beside the episode link, never inside it", () => {
  render(<EpisodeList seriesId={1399} episodes={[episode({})]} />);
  const link = screen.getByRole("link");
  expect(link).not.toContainElement(screen.getByTestId("watch-toggle"));
  expect(link.parentElement).toContainElement(screen.getByTestId("watch-toggle"));
});
```

Every existing test in that file must pass unmodified.

- [ ] **Step 3: Run** `npm test -- --run src/features/series` — Expected: the new tests FAIL.

- [ ] **Step 4: Implement**

- `EpisodeWatchToggle`: `null` unless `ready && seasonNumber >= 1 && episodeNumber >= 1`. `card` → HeroUI `Checkbox` with `aria-label={`Mark episode ${episodeNumber} as watched`}`. `page` → HeroUI `Button` with `aria-pressed`, text `Mark as watched` / `Watched`.
- `SeasonProgress`: `listed` = episodes with `episodeNumber >= 1`; `m = listed.length`; `n` = listed episodes in the watched set; `aired` = `listed` filtered by `isAired(airDate, todayIso())`. When `n > 0 && aired.every(watched)` the button reads `Mark season unwatched` and acts on **all listed** numbers; otherwise it reads `Mark season watched`, acts on the **aired** numbers and is disabled when `aired` is empty. Disabled while `isPending`.
- `EpisodeCard.tsx`: wrap the existing `<Link>` (every class unchanged) in `<div className="relative">` and add, as the Link's **sibling**, `<div className="absolute right-3 top-3 z-10">` holding `<EpisodeWatchToggle showId={Number(seriesId)} seasonNumber={episode.seasonNumber} episodeNumber={episode.episodeNumber} variant="card" />`. A checkbox inside the anchor is invalid HTML — the reason `MediaCard`'s heart is a sibling. The positioned div is empty and sizeless when signed out.
- `SeasonView.tsx`: after the `season.overview` paragraph, in the same `flex flex-col gap-5` column, add `<SeasonProgress showId={show.id} seasonNumber={parsed} episodes={season.episodes.map(({ episodeNumber, airDate }) => ({ episodeNumber, airDate }))} />`. Nothing above the `return` changes.

- [ ] **Step 5: Run** `npm test -- --run src/features/series` — Expected: PASS. Then the end-of-task check and `npm run build` (Expected: build succeeds; `/series/[id]/season/[seasonNumber]` listed).

- [ ] **Step 6: Commit**

```bash
git add src/features/series/EpisodeWatchToggle.tsx src/features/series/EpisodeWatchToggle.test.tsx \
  src/features/series/SeasonProgress.tsx src/features/series/SeasonProgress.test.tsx \
  src/features/series/EpisodeCard.tsx src/features/series/SeasonView.tsx src/features/series/EpisodeList.test.tsx
git commit -m "feat(episodes): watched checkbox, bulk toggle and progress on the season page"
```

---

### Task 5: Episode-page toggle and series progress line

**Files:**
- Create: `src/features/series/SeriesProgress.tsx`, `src/features/series/SeriesProgress.test.tsx`
- Modify: `src/features/series/EpisodeView.tsx:125-134` (after the facts row), `src/features/series/EpisodeView.test.tsx` (one mock line), `src/features/series/SeriesDetailsView.tsx:142-144` (one line between `KeyCrew` and `SeasonPicker`)

**Interfaces:**
- Consumes: `EpisodeWatchToggle`, `useEpisodeWatches`.
- Produces: `SeriesProgress` — default export, client, props `{ showId: number; seasons: Pick<Season, "seasonNumber" | "episodeCount">[] }`; root carries `data-series-progress`.

- [ ] **Step 1: Write the failing test** (hook mocked as in Task 4; `seasons` = season 0 with 5 episodes, season 1 with 10, season 2 with 52)

| Test | Assertions |
|---|---|
| `renders nothing until ready` | container empty |
| `renders nothing when no episode is watched` | ready, empty set → container empty |
| `counts against the season-count sum, excluding season 0` | 23 keys → text `23 of 62 episodes watched` |
| `never shows more watched than exist` | 70 keys → `62 of 62 episodes watched` |
| `renders nothing when the show lists no countable episodes` | `seasons: []`, 1 key → empty |

- [ ] **Step 2: Run** `npm test -- --run src/features/series/SeriesProgress.test.tsx` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement and mount**

- `SeriesProgress`: `total` = sum of `episodeCount` over seasons with `seasonNumber > 0` (the spec allows the count sum here); `n = Math.min(watched.size, total)`; `null` unless `ready && n >= 1`. A plain `<p data-series-progress className="text-sm text-white/60">`; no HeroUI.
- `SeriesDetailsView.tsx`: add `<SeriesProgress showId={show.id} seasons={show.seasons} />` between `<KeyCrew … />` and `<SeasonPicker … />`. It is a client component: no `Suspense`, nothing awaited. Do not touch the hero `<div className="relative">` block or the `getFavoriteKeys()` call.
- `EpisodeView.tsx`: directly after the facts-row `div` (air date / runtime / rating), in the same `flex flex-col gap-4` column, add `<EpisodeWatchToggle showId={show.id} seasonNumber={season} episodeNumber={number} variant="page" />`. `findEpisodeNeighbours` and the `Promise.all` are untouched.
- `EpisodeView.test.tsx`: add `vi.mock("@/features/series/EpisodeWatchToggle", () => ({ default: () => null }));` so importing `EpisodeView` for the `findEpisodeNeighbours` tests does not pull the server action and Prisma into jsdom.

- [ ] **Step 4: Run** `npm test -- --run src/features/series` — Expected: PASS. Then the end-of-task check and `npm run build`.

- [ ] **Step 5: Commit**

```bash
git add src/features/series/SeriesProgress.tsx src/features/series/SeriesProgress.test.tsx \
  src/features/series/EpisodeView.tsx src/features/series/EpisodeView.test.tsx src/features/series/SeriesDetailsView.tsx
git commit -m "feat(episodes): episode-page toggle and series progress line"
```

---

### Task 6: `ContinueWatching` home row

**Files:**
- Modify: `src/features/series/ContinueWatching.tsx` (replace the `null` placeholder)
- Create: `src/features/series/ContinueWatching.test.tsx`

**Interfaces:**
- Consumes: `getLastWatchedPerShow`; `nextEpisodeToWatch`, `nextSeasonWithEpisodes`, `todayIso`; `getTvShowDetails` (`@/lib/tmdb/series`); `getSeasonDetails` (`@/lib/tmdb/seasons`); `posterUrl`; `paths.episode`.
- Produces: default export `async function ContinueWatching()`, no props (final contract shape); root `<section data-continue-watching>`.

- [ ] **Step 1: Write the failing tests**

Mock `@/lib/actions/episodes`, `@/lib/tmdb/series`, `@/lib/tmdb/seasons` and `next/image`; render with `render(await ContinueWatching())` (pattern: `MediaGrid.test.tsx`); date fixed at `2026-12-02`. Fixtures: `last(showId, s, e)` builds an action row; every show is `title: "Show <id>"`, `posterPath: "/p<id>.jpg"`, seasons 1 and 2 with `episodeCount: 3`; every season answers three aired episodes.

| Test | Assertions |
|---|---|
| `renders nothing and calls no TMDB function without watch history` | action → `[]`; container empty; `getTvShowDetails` not called |
| `asks for 12 candidates` | `getLastWatchedPerShow` called with `12` |
| `links each card to the next episode and labels it` | `[last(1399, 1, 2)]` → heading `Continue Watching`; the link's `href` is `/series/1399/season/1/episode/3`, text contains `Show 1399` and `S1 · E3`; `img` named `Show 1399` has `src` `https://image.tmdb.org/t/p/w342/p1399.jpg`; `getSeasonDetails` called once |
| `rolls to the next season with a second fetch, never a third` | `[last(1399, 1, 3)]` → `href` `/series/1399/season/2/episode/1`; `getSeasonDetails` called twice |
| `drops a finished show without leaving the row short` | 7 candidates, the 2nd at S2E3 → 6 links |
| `shows at most 6 cards, most recently watched first` | 9 unfinished candidates → 6 links, hrefs in input order |
| `drops only the show whose TMDB fetch fails` | 2 candidates, `getTvShowDetails` rejects for the first → 1 link; `console.warn` called |
| `renders nothing and warns when the action throws` | container empty; `console.warn` called |
| `renders nothing when every candidate is finished` | container empty (no heading) |

- [ ] **Step 2: Run** `npm test -- --run src/features/series/ContinueWatching.test.tsx` — Expected: FAIL (placeholder renders `null`).

- [ ] **Step 3: Implement**

Constants `DISPLAY = 6`, `CANDIDATES = 12`. Per candidate, in a non-exported async helper: `Promise.all([getTvShowDetails(showId), getSeasonDetails(showId, last.seasonNumber)])`; `next = nextEpisodeToWatch(last, [season], today)`; only if that is `null`, `n = nextSeasonWithEpisodes(show.seasons, last.seasonNumber)` and, when `n !== null`, one more `getSeasonDetails(showId, n)` and a second `nextEpisodeToWatch` — never more than two season fetches. All candidates run under one `Promise.allSettled`; a rejected one is `console.warn`ed and skipped; fulfilled non-null results keep input order and are sliced to `DISPLAY`. The whole body is in a `try/catch` that `console.warn`s and returns `null` (pattern: `TrendingRow.tsx`). Zero cards → `null`.

Markup: copy `SeasonPicker.tsx`'s section (`Heading as="h2"`, horizontally scrolling `ul`, 160px `2/3` poster card, title fallback when `posterPath` is null). Each card is one `next/link` `Link` to `paths.episode(show.id, next.seasonNumber, next.episodeNumber)` holding the poster (`posterUrl(show.posterPath, "w342")`, `alt={show.title}`), the show title and `` `S${next.seasonNumber} · E${next.episodeNumber}` ``. No HeroUI component is needed; if you reach for one, read its docs first. Do not edit `src/app/page.tsx`.

- [ ] **Step 4: Run** the same command — Expected: PASS. Then the end-of-task check and `npm run build`.

- [ ] **Step 5: Commit**

```bash
git add src/features/series/ContinueWatching.tsx src/features/series/ContinueWatching.test.tsx
git commit -m "feat(episodes): Continue Watching home row"
```

---

### Task 7: Signed-in behavior script

**Files:**
- Create: `scripts/visual/signed-in/episodes.mjs`

**Interfaces:**
- Consumes the runner contract: `export default async function ({ page, base, test })`, where `page` is already signed in as the seeded user and `test(name, fn: (page) => Promise<string | void>)` or `test(name, viewport, fn)` runs `fn` on that shared signed-in page and records PASS/FAIL (a throw is a FAIL). Do not edit the runner `scripts/visual/signed-in.mjs`.
- Fixed data: Game of Thrones `1399`, season 1 (10 aired episodes).

- [ ] **Step 1: Write the script.** Selectors: `[data-season-progress]`, `[data-series-progress]`, `[data-continue-watching]`, `getByRole('checkbox', { name: 'Mark episode 1 as watched' })`, `getByRole('button', { name })`. After every mutating click, wait for the expected text, then `page.reload({ waitUntil: 'networkidle' })` and assert again — proof the write reached the database, not just the optimistic cache.

| Check | Assertions |
|---|---|
| `episodes: reset` | on `/series/1399/season/1` wait for `[data-season-progress]`; unless it reads `0 of 10 watched`, click `Mark season watched` if offered, then `Mark season unwatched`; ends at `0 of 10 watched` (makes a failed run re-runnable) |
| `episodes: checkbox marks one episode` | check episode 1 → `1 of 10 watched`; still checked after reload; the checkbox has no `a` ancestor |
| `episodes: episode page toggle` | `/series/1399/season/1/episode/2`: click `Mark as watched` → button `Watched`, `aria-pressed="true"`, still so after reload; season page reads `2 of 10 watched` |
| `episodes: series progress line` | `/series/1399`: `[data-series-progress]` matches `/^2 of \d+ episodes watched$/` |
| `episodes: continue watching links to the next episode` | `/`: `[data-continue-watching] a[href="/series/1399/season/1/episode/3"]` contains `S1 · E3`; the row's `y` is above the "Trending This Week" heading's |
| `episodes: mark season watched rolls to the next season` | season page: `Mark season watched` → `10 of 10 watched`, button now `Mark season unwatched`; `/` links to `/series/1399/season/2/episode/1` with `S2 · E1` |
| `episodes: status codes unchanged when signed in` | `goto` status `200` for `/series/1399/season/1` and `/series/1399/season/1/episode/1`; `404` for `/series/1399/season/99` and `/series/1399/season/1/episode/999` |
| `episodes: cleanup` | `Mark season unwatched` → `0 of 10 watched`; `/` has no `[data-continue-watching] a[href^="/series/1399/"]`; `/series/1399` has no `[data-series-progress]` |
| `episodes: nothing renders signed out` | in a fresh context (`page.context().browser().newContext()`, closed afterwards): season page has 0 `[data-season-progress]` and 0 checkboxes; episode page has no `Mark as watched` button; `/series/1399` has 0 `[data-series-progress]`; `/` has 0 `[data-continue-watching]` |

- [ ] **Step 2: Run it**

```bash
npm run build
(PORT=3104 npm run start &) ; sleep 8
npm run visual:signed-in -- http://localhost:3104
kill $(lsof -ti :3104)
```

Expected: `e2e user ready`, then every `episodes:` check `PASS` with no console errors, exit code 0.

- [ ] **Step 3: Commit**

```bash
git add scripts/visual/signed-in/episodes.mjs
git commit -m "test(episodes): signed-in behavior checks for episode tracking"
```

---

### Task 8: Final verification

**Files:** none. A fix goes to the owning task's files with its own commit.

- [ ] **Step 1: Static checks**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```
Expected: lint clean, no type errors, every Vitest file passes (seven are new), build succeeds.

- [ ] **Step 2: Ownership and `loading.tsx`**

```bash
git diff --name-only program/your-library...HEAD
git diff --name-only program/your-library...HEAD | grep -c "loading.tsx"      # 0
```
Expected: the list holds only `src/lib/actions/episodes*`, files under `src/features/series/` and `scripts/visual/signed-in/episodes.mjs`; `git diff program/your-library...HEAD -- src/features/series/SeriesDetailsView.tsx` shows exactly one import and one mounted line.

- [ ] **Step 3: Behavior harness, including 33–34**

```bash
(PORT=3104 npm run start &) ; sleep 8
node scripts/visual/behavior.mjs http://localhost:3104 && node scripts/visual/spa-nav.mjs http://localhost:3104
```
Expected: every check `PASS`, in particular `33. notFound() returns a real HTTP 404 on every required-data route` and `34. valid pages still return 200 after the 404 fix`; the spa-nav run that follows is green.

- [ ] **Step 4: Signed-in checks** — `npm run visual:signed-in -- http://localhost:3104` → every `episodes:` check `PASS`.

- [ ] **Step 5: Signed-out pixels**

```bash
npm run visual:shoot -- scripts/visual/out/yl-4 http://localhost:3104
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/yl-4 scripts/visual/out/yl-4-report
kill $(lsof -ti :3104)
```
Expected: zero changed pixels for `series-1399-season-1-{390,768,1440}` and `series-1399-season-1-episode-1-{390,768,1440}`. `home-*` and `series-51025-*` carry live TMDB rankings: a diff there must be card-content drift only (same boxes, different posters or titles) — open the report to confirm; any layout shift is a failure. Do **not** re-baseline.

- [ ] **Step 6: Report** the branch as ready to merge into `program/your-library`, with the output of steps 1–5. Do not merge, push or edit `CLAUDE.md`; the integration pass documents this feature.
