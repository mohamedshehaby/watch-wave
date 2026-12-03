# Your Library — program design

Date: 2026-12-02. Status: awaiting approval.

## Intent

Watch Wave browses TMDB well but remembers almost nothing about the person
using it. The database holds one user-owned table (`Favorite`), `/profiles`
is a static "Who is watching?" screen, creating an account does not sign the
user in, and nothing runs in CI. This program makes the app worth signing in
to: it keeps track of what the user wants to watch, has watched and thinks of
it, and uses that to shape the home page.

## Goals

1. **Account basics** — signing up signs the user in; a real account page;
   CI on every push.
2. **Watchlist and watched** — a per-title status, separate from favorites,
   and a `/watchlist` page.
3. **Ratings** — the user's own 1–10 rating per title.
4. **Episode tracking** — mark episodes watched, per-season progress, a
   "Continue watching" home row.
5. **Personalised home** — "Because you liked X" rows, and recently viewed
   stored on the account.

## Non-goals

Custom lists, a watch-provider region setting, reviews or any social feature,
avatar upload, password reset and email verification, importing from other
services, new-episode notifications, Torrent Search, light mode, translations.
Marking episodes never changes a show's watchlist/watched status, and marking
a show watched never marks its episodes; the two stay independent.

## Anti-goals

The program has failed, even if every feature works, if any of these happen:

- The signed-out experience changes. Every existing pixel baseline is shot
  signed out and must stay untouched, so every new control and row renders
  **nothing** when signed out (my call). The one deliberate exception is
  `/profiles`: today it renders "Who is watching?" to signed-out visitors; it
  will redirect to `/auth` instead, and its three baselines and its entry in
  `scripts/visual/shoot.mjs` are removed.
- A detail, season, episode or person page gets slower or loses its HTTP 404.
  This program adds no awaited database read before a page's first byte and no
  `loading.tsx` on a route that can `notFound()`. (The detail views already
  await `getFavoriteKeys()`; that stays as it is and is not copied.)
- One user's data is served to another. Nothing user-specific goes through
  `tmdbFetch`'s 24h cache or any shared cache; pages that render user data on
  the server are `force-dynamic`.
- A TMDB or database failure in a new home row blanks the home page.

## Constraints

- Everything in `CLAUDE.md` holds: `paths.*()` for hrefs, `parseId`/`parsePage`
  for params, `buildMetadata` for metadata, HeroUI v3 only through the
  `heroui-react` skill and MCP docs, raw `<h1>` for page titles.
- Schema changes are committed Prisma migrations, never `db push`.
- `next build` does not run migrations, so production must be migrated by
  hand (`npx prisma migrate deploy`) before `main` is pushed.
- Secrets and test credentials never appear in chat, commits or logs.

## Approaches

**A. One table per feature, mirroring `Favorite` (chosen).** `WatchStatus`,
`Rating`, `EpisodeWatch`, `RecentView`, each with its own server-action file
that copies the contract of `src/lib/actions/favorites.ts`. Removing a status
or rating is a row delete. The features share no rows, no columns and no
action files, so they can be built at the same time in separate worktrees.
Cost: the library page runs two or three small queries instead of one.

**B. One `LibraryEntry` row per user and title**, holding favorite, status and
rating together. One query serves the library page, but it means migrating the
existing `Favorite` data, deciding when a row with nothing set gets deleted,
and every feature editing the same table and action file — which rules out
building them in parallel.

**C. Browser storage only**, like today's recently-viewed row. No schema work,
but nothing follows the user to another device, which is the point of the
program.

A is chosen (my call, since the how was handed to me) because it matches the
pattern already in the codebase and is the only one that lets the work fan out
across worktrees.

## Data model

All four tables are created by **one migration in sub-project 1**, so no later
sub-project edits `prisma/schema.prisma` and parallel branches cannot produce
conflicting migrations. Every table has a cuid `id`, a `userId` relation with
`onDelete: Cascade`, and the columns below.

| Table | Columns | Unique | Index |
|---|---|---|---|
| `WatchStatus` | `mediaType`, `tmdbId`, `title`, `posterPath?`, `status` (`WatchState` enum: `WATCHLIST`, `WATCHED`), `updatedAt` | `userId, mediaType, tmdbId` | `userId, status, updatedAt` |
| `Rating` | `mediaType`, `tmdbId`, `title`, `posterPath?`, `value` (Int, 1–10, enforced by a `CHECK` constraint in the migration SQL and by zod), `updatedAt` | `userId, mediaType, tmdbId` | `userId, updatedAt` |
| `EpisodeWatch` | `showId`, `seasonNumber`, `episodeNumber`, `watchedAt` | `userId, showId, seasonNumber, episodeNumber` | `userId, watchedAt` |
| `RecentView` | `mediaType`, `tmdbId`, `summary` (Json, the `MediaSummary` that `pickSummary` already produces), `viewedAt` | `userId, mediaType, tmdbId` | `userId, viewedAt` |

`mediaType` stays a plain string (`"movie"` / `"tv"`) as it is on `Favorite`.

## Shared rules for every new server action

- `currentUserId()` moves out of `favorites.ts` into `src/lib/auth/currentUserId.ts`
  (sub-project 1) and every action uses it.
- Mutations validate input with zod and return `{ error: "unauthenticated" }`
  when there is no session; reads return an empty result. Nothing throws for a
  missing session.
- Client controls copy `FavoriteButton`'s mutation shape: optimistic update
  through `useMutation`, roll back on error. Unlike it, they take no
  server-passed initial state: each reads its own state with a client
  `useQuery` after hydration (gated on `useIsHydrated` and a session) and
  renders nothing until that resolves, and nothing at all when signed out.
- Each action file gets a Vitest file with a mocked `db`, on the pattern of
  `src/lib/actions/favorites.test.ts`.

## Sub-projects

### 1. Account basics and foundation (first, alone)

- **Sign-in after sign-up.** `createAccount` stops importing `signIn` from
  `next-auth/react` (it cannot work inside a server action) and returns a
  success state; `CreateAccountForm` then calls the client `signIn("credentials")`
  with the values just submitted and goes to the home page. The "Known quirks"
  entry in `CLAUDE.md` is removed. `LoginForm` also stops sending every
  sign-in to `/profiles` and lands on the home page.
- **Account page at `/profiles`.** Replaces the "Who is watching?" screen:
  avatar (the OAuth image, otherwise initials), name, email, counts of
  favorites / watchlist / watched / ratings linking to their pages, an
  editable name, sign out, and "Delete account" behind a confirmation dialog
  that requires typing the account email. Deletion removes the `User` row;
  cascades remove everything else. Signed-out visitors are redirected to
  `/auth` (new behaviour, see Anti-goals).
- **Foundation.** The migration above; the shared `currentUserId`; new `paths`
  entries for every route this program adds (`watchlist(tab?)` at minimum), so
  later branches do not all edit `paths.ts`; "Account" and "Watchlist" entries
  in the avatar dropdown (`NavbarAuthAvatar`), which only exists when signed in.
- **Mount points.** So that wave-2 branches never edit the same file, this
  sub-project wires placeholder components that render `null` into their final
  positions, and each later sub-project only fills in its own file:
  a `HeroLibraryControls` row in both detail heroes, left of the existing
  share and favorite buttons (which are not moved), holding `StatusControls`
  (sub-project 2) and `RatingControl` (3); and in `app/page.tsx`
  `ContinueWatching` (4) and `BecauseYouLiked` (5b). `RecentlyViewed` already
  exists and belongs to 5a.
- **CI.** `.github/workflows/ci.yml` on push and pull request: `npm ci`,
  `prisma generate`, lint, `tsc --noEmit`, `vitest --run`, `next build`. It
  must pass with no repository secrets configured; if the build cannot run
  without real environment values the builder supplies placeholders in the
  workflow, not secrets.

### 2. Watchlist and watched (parallel)

- Two toggle buttons in both detail heroes, left of the share button:
  bookmark ("Add to watchlist") and check ("Mark as watched"). A title has at
  most one status; choosing the other replaces it, choosing the active one
  clears it.
- `/watchlist?tab=watchlist|watched&page=` — `force-dynamic`, redirects to
  `/auth` when signed out, unknown `tab` falls back to `watchlist`, URL-driven
  HeroUI `Tabs` on the pattern of `TrendingToggle`, a grid on the pattern of
  `FavoritesGrid`, newest first, an empty state per tab. It may have a
  `loading.tsx` because it cannot 404.

```
 Watchlist
 [ Watchlist 12 ] [ Watched 48 ]
 ┌────┐ ┌────┐ ┌────┐ ┌────┐
 │    │ │    │ │    │ │    │   poster cards, newest first
 └────┘ └────┘ └────┘ └────┘
```

### 3. Ratings (parallel)

- A star control in both detail heroes beside the status buttons. It shows the
  user's rating ("★ 8") or an outline star; pressing it opens a popover with
  ten stars and a "Clear rating" action. Keyboard operable.
- `getRatings()` (newest first) and `getRatingMap()` (`"mediaType:id" → value`)
  server actions, and a `RatedGrid` component that renders rated titles with
  the rating as a badge. Wiring it into `/watchlist` as a third tab happens in
  the integration pass, so this branch never touches sub-project 2's files.

### 4. Episode tracking (parallel)

- Season page: a watched checkbox on each `EpisodeCard`, a "Mark season
  watched / unwatched" button and an "n of m watched" progress bar in the
  header. Episode page: a "Mark as watched" toggle. Only episodes with
  `episodeNumber >= 1` in seasons with `seasonNumber > 0` count, matching
  `findEpisodeNeighbours` and `SeasonPicker`.
- Series detail page: one overall progress line ("23 of 62 episodes watched")
  when the user has watched at least one; rendered client-side or in a
  `Suspense` after required data, nothing when signed out.
- **Continue watching** home row, placed above "Trending This Week": up to 6
  shows, most recently watched first. Each card shows the show poster and
  "S2 · E5", and links to the next unwatched episode — the next episode in the
  same season, otherwise the first episode of the next season that has
  episodes. "Next" is counted from the user's most recently watched episode of
  that show (ties on timestamp, as after "Mark season watched", go to the
  highest season and episode). Episode order comes from the real episode list
  (`getSeasonDetails`, cached 24h; at most two season fetches per card), never
  from count arithmetic, and episodes with no air date or one in the future
  are skipped. A show with nothing aired left to watch drops out of the row.
  The series-page "23 of 62" line may use the season `episodeCount` sum. Optional-section
  rules apply: catch, `console.warn`, render nothing; nothing when signed out.

### 5. Personalised home (5a parallel, 5b after ratings)

- **5a. Synced recently viewed.** When signed in, `RecordRecentlyViewed` calls a
  `recordRecentView` action instead of writing local storage (upsert, keep the newest 12), and
  `RecentlyViewed` shows the server list; when signed out both behave exactly
  as today. Signed-in views are not written to local storage and local entries
  are never merged into an account, so a shared browser cannot leak one
  person's history into another's account. `src/lib/recent.ts` rules (cap, dedupe key, order) stay
  the single definition and are reused server-side.
- **5b. Because you liked X.** Up to two home rows below "Continue watching".
  Seeds: the user's most recent ratings of 8 or more, falling back to most
  recent favorites when there are fewer than two. Each row is the first page
  of `getMovieRecommendations` / `getTvRecommendations` for its seed, minus
  titles the user has already rated or marked watched, hidden if fewer than 4
  remain. Optional-section rules apply.

### Integration pass (last)

Add the "Rated" tab to `/watchlist`; show the rating badge on `/favorites` and
`/watchlist` cards; check the filled hero row and home-row order at 390, 768
and 1440; update `CLAUDE.md`, the
sitemap/robots (`/watchlist` is disallowed like `/favorites`); run the whole
verification list below.

Hero action row after integration:

```
 [ ＋ Watchlist ] [ ✓ Watched ] [ ★ 8 ]   [ share ] [ ♥ ]
```

## Execution

Requested by the user: as many worktrees and agents as the work allows.

- Program branch `program/your-library`; every sub-project gets its own
  worktree under `.worktrees/` and its own branch, merged back into the
  program branch, which merges to `main` only after full verification.
- **Wave 1:** sub-project 1, alone — everything else depends on its migration
  and shared files.
- **Wave 2:** four worktrees at once — 2, 3, 4 and 5a. Their file sets are
  disjoint because sub-project 1 already wired every mount point.
- **Wave 3:** 5b and the integration pass.
- One implementation plan per sub-project, written before its wave starts;
  each executed task-by-task by subagents with a separate reviewer per task.
- Development runs against a Neon child branch of `production`, not
  production itself (my call; creating it needs the user's go-ahead because it
  changes the Neon project). Each worktree gets a copy of the gitignored
  `.env` pointing at that branch. Production is migrated once, at the end.
- CI can only go green on GitHub, so the program branch is pushed to `origin`
  once sub-project 1 lands (needs the user's go-ahead; earlier programs stayed
  local until finished).

## Verification (program exit)

Lint, `tsc --noEmit`, all Vitest tests, `next build`; behavior and spa-nav
harness green including status-code checks 33–34; pixel diff against the
existing signed-out baselines with zero unintended changes; new behavior
checks for each feature run signed in as a seeded test user on the Neon dev
branch, with its credentials read from a gitignored file; CI green on the
program branch.

## Left to the builder

Component and file names beyond those named here; icon choices; exact HeroUI
components (verified against MCP docs); the popover vs. inline layout of the
rating control on small screens; how the signed-in behavior checks
authenticate; pagination size on `/watchlist`; whether series-level progress
is fetched by a client query or a streamed server component.

## Interface contract (binding for every plan)

Six plans are written and executed independently; these names are how they
agree. A plan may add names, never rename these.

**Branches, worktrees, plan files** (worktrees live in `.worktrees/<name>`,
branch from and merge into `program/your-library`):

| Sub-project | Branch | Plan file in `docs/superpowers/plans/` |
|---|---|---|
| 1 | `feat/yl-1-foundation` | `2026-12-02-yl-1-foundation.md` |
| 2 | `feat/yl-2-watchlist` | `2026-12-02-yl-2-watchlist.md` |
| 3 | `feat/yl-3-ratings` | `2026-12-02-yl-3-ratings.md` |
| 4 | `feat/yl-4-episodes` | `2026-12-02-yl-4-episodes.md` |
| 5a | `feat/yl-5a-recent-sync` | `2026-12-02-yl-5a-recent-sync.md` |
| 5b + integration | `feat/yl-5b-integration` | `2026-12-02-yl-5b-integration.md` |

**Created by sub-project 1 and final from then on**

- Neon child branch `your-library-dev` of `production`; `.env` in every
  worktree is a copy pointing at it.
- Prisma models exactly as in "Data model"; enum `WatchState { WATCHLIST WATCHED }`.
- `src/lib/auth/currentUserId.ts` — `export async function currentUserId(): Promise<string | null>`.
- `src/lib/types/library.ts` (re-exported from `@/lib/types`):
  `LibraryMedia = { mediaType: MediaType; tmdbId: number; title: string; posterPath: string | null }`,
  `WatchStateValue = "watchlist" | "watched"`, `WatchlistTab = WatchStateValue | "rated"`,
  `Unauthenticated = { error: "unauthenticated" }`.
- `paths.watchlist(tab?: WatchlistTab, page?: number)` → `/watchlist`,
  `/watchlist?tab=watched`, `/watchlist?tab=rated`, with `&page=` only above 1;
  the default tab `watchlist` is omitted. `paths.profiles()` stays the account URL.
- `src/features/library/HeroLibraryControls.tsx` — client component, props
  `LibraryMedia`; a new absolutely-positioned flex row to the left of the
  existing share button in both detail views (share and favorite buttons are
  not moved). It renders `<StatusControls {...media} />` then
  `<RatingControl {...media} />` and is itself final.
- `src/app/page.tsx` renders `<ContinueWatching />` above `<TrendingRow />`
  and `<BecauseYouLiked />` directly below `<ContinueWatching />`, each in its
  own `Suspense` with a `null` fallback.
- `scripts/visual/signed-in.mjs` — runner that signs in as the seeded test
  user (credentials from gitignored `.env.e2e`, seeded by
  `scripts/visual/seed-e2e-user.mjs`), then imports and runs every
  `scripts/visual/signed-in/*.mjs`, each of which default-exports
  `async function (ctx: { page, base, test })`. npm script `visual:signed-in`.

**Placeholders created by sub-project 1 (render `null`), filled by their owner**

| File | Owner | Shape |
|---|---|---|
| `src/features/library/StatusControls.tsx` | 2 | client, props `LibraryMedia` |
| `src/features/ratings/RatingControl.tsx` | 3 | client, props `LibraryMedia` |
| `src/features/series/ContinueWatching.tsx` | 4 | async server component, no props |
| `src/features/media/BecauseYouLiked.tsx` | 5b | async server component, no props |

**Server actions** (`"use server"` files in `src/lib/actions/`; every mutation
returns its success shape or `Unauthenticated`)

- `watchStatus.ts` (2): `setWatchStatus(input: LibraryMedia & { status: WatchStateValue | null }): Promise<{ status: WatchStateValue | null } | Unauthenticated>`;
  `getWatchStatus(mediaType: MediaType, tmdbId: number): Promise<WatchStateValue | null>`;
  `getWatchStatusPage(status: WatchStateValue, page: number): Promise<{ items: WatchStatus[]; total: number; pageSize: number }>`;
  `getWatchStatusCounts(): Promise<{ watchlist: number; watched: number }>`;
  `getWatchedKeys(): Promise<string[]>` (`"mediaType:tmdbId"`).
- `ratings.ts` (3): `setRating(input: LibraryMedia & { value: number | null }): Promise<{ value: number | null } | Unauthenticated>`;
  `getRating(mediaType: MediaType, tmdbId: number): Promise<number | null>`;
  `getRatings(): Promise<Rating[]>` (newest first);
  `getRatingMap(): Promise<Record<string, number>>`.
  Component `src/features/ratings/RatedGrid.tsx` — server component, no props.
- `episodes.ts` (4): `setEpisodeWatched(input: { showId: number; seasonNumber: number; episodeNumber: number; watched: boolean }): Promise<{ watched: boolean } | Unauthenticated>`;
  `setSeasonWatched(input: { showId: number; seasonNumber: number; episodeNumbers: number[]; watched: boolean }): Promise<{ count: number } | Unauthenticated>`;
  `getWatchedEpisodes(showId: number): Promise<{ seasonNumber: number; episodeNumber: number }[]>`;
  `getLastWatchedPerShow(limit: number): Promise<{ showId: number; seasonNumber: number; episodeNumber: number; watchedAt: Date }[]>`.
- `recentViews.ts` (5a): `recordRecentView(summary: MediaSummary): Promise<{ ok: true } | Unauthenticated>`;
  `getRecentViews(): Promise<RecentItem[]>`.
- `account.ts` (1): `updateName`, `deleteAccount`, `getLibraryCounts(): Promise<{ favorites: number; watchlist: number; watched: number; ratings: number }>`
  (counts straight from the tables, which exist after the migration).

**File ownership rules**

- Only sub-project 1 and the integration pass edit `CLAUDE.md`,
  `prisma/schema.prisma`, `src/app/paths.ts`, `src/app/page.tsx`, the two
  detail views' hero markup, `NavbarAuthAvatar.tsx`, `package.json` and
  `scripts/visual/{shoot,behavior,signed-in}.mjs`.
- Sub-project 2 owns `src/app/watchlist/**` and `src/features/library/**`
  (except `HeroLibraryControls.tsx`); 3 owns `src/features/ratings/**`;
  4 owns `src/features/series/{EpisodeCard,EpisodeList,SeasonView,EpisodeView,ContinueWatching}.tsx`,
  new files under `src/features/series/`, and may add one progress line (a
  client component, or `Suspense`-wrapped) to `SeriesDetailsView.tsx` outside
  the hero; 5a owns
  `src/features/media/{RecentlyViewed,RecordRecentlyViewed}.tsx` and
  `src/lib/recent.ts`. Each owns its action file, its tests and its
  `scripts/visual/signed-in/<name>.mjs`.

**Conventions every plan follows**

- Session gate on the client is `useCurrentUser()` (it already wraps
  `useIsHydrated`, and the navbar already runs its query on every page). No
  plan uses `useSession`.
- Server actions zod-parse their input before the session check, as
  `toggleFavorite` does; invalid input throws even when signed out.
- `WatchStatus.updatedAt` and `Rating.updatedAt` are `@updatedAt`.
  `EpisodeWatch.watchedAt` and `RecentView.viewedAt` are `@default(now())`
  and are set explicitly by the actions on every write.
- `src/features/ratings/RatingBadge.tsx` (3): default export, props
  `{ value: number | null }`, renders nothing for `null`. It is distinct from
  the existing TMDB-score `src/features/common/RatingBadge.tsx`.
- Signed-in harness: `ctx.test(name, fn)` or `ctx.test(name, viewport, fn)`,
  where `fn` receives the shared signed-in `page`. `npm run visual:signed-in -- [baseUrl]`.
- Dev-server port per worktree, so parallel harness runs never collide:
  yl-1 `3101`, yl-2 `3102`, yl-3 `3103`, yl-4 `3104`, yl-5a `3105`, yl-5b `3106`.
- Nobody edits the barrel `src/lib/actions/index.ts`; import action files by path.
- "Continue watching" counts "next" from the most recently watched episode
  only; it does not check whether later episodes are already marked.
