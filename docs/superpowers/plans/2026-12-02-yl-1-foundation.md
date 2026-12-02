# Your Library 1 — Account Basics and Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make signing up sign the user in, replace `/profiles` with a real account page, and lay every shared piece (database tables, shared helpers, mount points, signed-in test harness, CI) that the five later Your Library sub-projects build on.

**Architecture:** One Prisma migration creates all four library tables on a Neon child branch, so no later branch touches the schema. Shared names (`currentUserId`, `LibraryMedia`, `paths.watchlist`) and `null`-rendering placeholder components are wired into their final positions now, so wave-2 branches each fill in only their own file. Account features follow the existing `favorites.ts` contract: server actions that never throw for a missing session.

**Tech Stack:** Next.js 16 App Router, React 19, Prisma 6 on Neon Postgres, NextAuth v4 (JWT), TanStack Query 5, Zod 4, HeroUI v3, Vitest, Playwright (in `scripts/visual/`), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-02-your-library-design.md` — its "Interface contract" section is binding. Read it and the repo's `CLAUDE.md` before any task.

## Global Constraints

- Work in worktree `.worktrees/yl-1-foundation` on branch `feat/yl-1-foundation`, branched from and merged back into `program/your-library`. Never commit to `main`.
- Secrets and test credentials never appear in chat, commits, logs or command output. Never `cat`, `grep` or echo `.env` / `.env.e2e` values; compare them only through hashes.
- Schema changes only through `npx prisma migrate dev --name <name>`; never `db push`, never `migrate reset`. If Prisma asks to reset the database, stop and report.
- Signed-out rendering stays pixel-identical on every page except `/profiles`. Every new control and row renders nothing when signed out.
- No awaited database read is added before a detail, season, episode or person page's first byte, and no `loading.tsx` is added anywhere.
- `paths.*()` for every href; `buildMetadata` for metadata; raw `<h1>` for page titles (`Heading` only implements `h2`).
- HeroUI v3 API is never written from memory: every UI task starts by loading the `heroui-react` skill and reading the named components' docs through the heroui-react MCP tools.
- Contract names are final: a task may add names, never rename one listed in the spec's "Interface contract".
- Version ceilings: ESLint 9, TypeScript 5.x. Add no dependencies.
- `TMBD_BASE_URL` is misspelled on purpose. Do not rename it.
- This worktree's server runs on port **3101** in every command (other worktrees run servers at the same time), never 3100. `npm run visual:behavior -- <url>` hands the URL only to `spa-nav.mjs` (see `scripts/visual/README.md`), so the behavior checks are run as `node scripts/visual/behavior.mjs <url> && node scripts/visual/spa-nav.mjs <url>`.

## Review Focus

1. **A deleted account's cookie is still a valid JWT.** After deletion every action must treat the visitor as signed out. Pinned in Task 2 (`currentUserId` returns `null` when the session's user row is gone) and Task 4 (the client signs out after deleting).
2. **Delete confirmation typed with different case or stray spaces** (`" Ada@Example.com "`). It is the same email and must be accepted; anything else must delete nothing. Pinned in Task 4.
3. **A name that is blank, whitespace-only or longer than 50 characters.** Must return `{ error: "invalid" }` and write nothing. Pinned in Task 4.
4. **Signing up with an email that already exists.** Must show "Email already exists" and must not attempt a sign-in. Pinned in Task 3.
5. **A credentials user has `image: ""`** (`createAccount.ts:65` stores an empty string). The account page must show initials, not a broken image. Pinned in Task 8's harness check.

---

### Task 1: Dev database branch, worktree and the migration

**Files:**
- Modify (gitignored, never committed): `.env` in the repo root, copied into the worktree
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_your_library/migration.sql`

**Interfaces:**
- Produces: Neon branch `your-library-dev`; `.env` carrying its `DATABASE_URL` / `DATABASE_URL_UNPOOLED` plus the non-secret marker `NEON_BRANCH=your-library-dev`; Prisma models `WatchStatus`, `Rating`, `EpisodeWatch`, `RecentView` and enum `WatchState` on `@prisma/client`.

- [ ] **Step 1: Create the Neon child branch and repoint `.env`** (run from the repo root, not the worktree)

```bash
before=$(grep '^DATABASE_URL=' .env | shasum)
neon branches create --project-id lingering-darkness-45069948 --name your-library-dev --parent production > /dev/null
neon link --project-id lingering-darkness-45069948 --branch your-library-dev -y > /dev/null
after=$(grep '^DATABASE_URL=' .env | shasum)
[ "$before" != "$after" ] && echo "env repointed" || echo "env NOT repointed"
grep -q '^NEON_BRANCH=' .env || echo 'NEON_BRANCH=your-library-dev' >> .env
```

Expected: `env repointed`. If it prints `env NOT repointed`, rewrite the two lines without displaying them:

```bash
POOLED=$(neon connection-string your-library-dev --project-id lingering-darkness-45069948 --pooled) \
DIRECT=$(neon connection-string your-library-dev --project-id lingering-darkness-45069948) \
node -e 'const fs=require("fs");let s=fs.readFileSync(".env","utf8");const set=(k,v)=>{const l=`${k}="${v}"`;s=new RegExp(`^${k}=.*$`,"m").test(s)?s.replace(new RegExp(`^${k}=.*$`,"m"),()=>l):s+`\n${l}\n`};set("DATABASE_URL",process.env.POOLED);set("DATABASE_URL_UNPOOLED",process.env.DIRECT);fs.writeFileSync(".env",s)'
```

Then re-run the hash comparison. Verify the branch exists: `neon branches list --project-id lingering-darkness-45069948` lists `your-library-dev` with parent `production`.

- [ ] **Step 2: Create the worktree and install**

```bash
git worktree add .worktrees/yl-1-foundation -b feat/yl-1-foundation program/your-library
cp .env .worktrees/yl-1-foundation/.env
cd .worktrees/yl-1-foundation && npm install && (cd scripts/visual && npm install && npx playwright install chromium)
```

All later steps run inside `.worktrees/yl-1-foundation`.

- [ ] **Step 3: Add the models to `prisma/schema.prisma`**

Add four relation fields to `User` (after `favorites Favorite[]`, `schema.prisma:28`): `watchStatuses WatchStatus[]`, `ratings Rating[]`, `episodeWatches EpisodeWatch[]`, `recentViews RecentView[]`. Append:

```prisma
enum WatchState {
  WATCHLIST
  WATCHED
}

model WatchStatus {
  id         String     @id @default(cuid())
  userId     String
  mediaType  String
  tmdbId     Int
  title      String
  posterPath String?
  status     WatchState
  updatedAt  DateTime   @updatedAt
  user       User       @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, mediaType, tmdbId])
  @@index([userId, status, updatedAt])
}

model Rating {
  id         String   @id @default(cuid())
  userId     String
  mediaType  String
  tmdbId     Int
  title      String
  posterPath String?
  value      Int
  updatedAt  DateTime @updatedAt
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, mediaType, tmdbId])
  @@index([userId, updatedAt])
}

model EpisodeWatch {
  id            String   @id @default(cuid())
  userId        String
  showId        Int
  seasonNumber  Int
  episodeNumber Int
  watchedAt     DateTime @default(now())
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, showId, seasonNumber, episodeNumber])
  @@index([userId, watchedAt])
}

model RecentView {
  id        String   @id @default(cuid())
  userId    String
  mediaType String
  tmdbId    Int
  summary   Json
  viewedAt  DateTime @default(now())
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, mediaType, tmdbId])
  @@index([userId, viewedAt])
}
```

- [ ] **Step 4: Generate the migration without applying it, add the CHECK, then apply**

```bash
npx prisma migrate dev --name your_library --create-only
```

Append to the generated `prisma/migrations/<timestamp>_your_library/migration.sql`:

```sql
-- Prisma cannot express CHECK constraints; a rating is always 1-10.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_value_check" CHECK ("value" BETWEEN 1 AND 10);
```

```bash
npx prisma migrate dev
```

Expected: `Applying migration ..._your_library` then "Your database is now in sync with your schema."

- [ ] **Step 5: Verify the constraint and the tables exist on the dev branch**

```bash
node --env-file=.env -e 'const{PrismaClient}=require("@prisma/client");const db=new PrismaClient();db.$queryRaw`select conname from pg_constraint where conname = ${"Rating_value_check"}`.then(async r=>{console.log(r.length, await db.watchStatus.count(), await db.rating.count(), await db.episodeWatch.count(), await db.recentView.count());await db.$disconnect()})'
```

Expected: `1 0 0 0 0`. Then `npx tsc --noEmit` exits 0.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(db): add the Your Library tables in one migration"
```

---

### Task 2: Shared names — `currentUserId`, library types, `paths.watchlist`

**Files:**
- Create: `src/lib/auth/currentUserId.ts`, `src/lib/auth/currentUserId.test.ts`, `src/lib/types/library.ts`
- Modify: `src/lib/actions/favorites.ts:4-5,25-33`, `src/lib/types/index.ts`, `src/app/paths.ts`, `src/app/paths.test.ts`

**Interfaces:**
- Produces:
  - `export async function currentUserId(): Promise<string | null>` in `@/lib/auth/currentUserId`
  - From `@/lib/types`: `LibraryMedia = { mediaType: MediaType; tmdbId: number; title: string; posterPath: string | null }`, `WatchStateValue = "watchlist" | "watched"`, `WatchlistTab = WatchStateValue | "rated"`, `Unauthenticated = { error: "unauthenticated" }`
  - `paths.watchlist(tab?: WatchlistTab, page?: number): string`

- [ ] **Step 1: Write the failing tests**

`src/lib/auth/currentUserId.test.ts` — mock `next-auth` (`getServerSession`), `@/lib/auth/authOptions` and `@/lib/db` with `vi.hoisted`, exactly as `src/lib/actions/favorites.test.ts:3-31` does:

```ts
it("returns null when there is no session, without touching the db", async () => {
  mockGetServerSession.mockResolvedValue(null);
  expect(await currentUserId()).toBeNull();
  expect(mockFindUniqueUser).not.toHaveBeenCalled();
});
it("returns null when the session has no email", async () => {
  mockGetServerSession.mockResolvedValue({ user: { name: "Ada" } });
  expect(await currentUserId()).toBeNull();
});
it("returns null when the session's user row no longer exists (deleted account)", async () => {
  mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
  mockFindUniqueUser.mockResolvedValue(null);
  expect(await currentUserId()).toBeNull();
});
it("returns the user id", async () => {
  mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
  mockFindUniqueUser.mockResolvedValue({ id: "user1" });
  expect(await currentUserId()).toBe("user1");
  expect(mockFindUniqueUser).toHaveBeenCalledWith({ where: { email: "a@b.com" }, select: { id: true } });
});
```

Add to `src/app/paths.test.ts`:

```ts
it("builds the watchlist route, omitting the default tab and page 1", () => {
  expect(paths.watchlist()).toBe("/watchlist");
  expect(paths.watchlist("watchlist")).toBe("/watchlist");
  expect(paths.watchlist("watched")).toBe("/watchlist?tab=watched");
  expect(paths.watchlist("rated")).toBe("/watchlist?tab=rated");
  expect(paths.watchlist("watchlist", 1)).toBe("/watchlist");
  expect(paths.watchlist("watchlist", 3)).toBe("/watchlist?page=3");
  expect(paths.watchlist("watched", 2)).toBe("/watchlist?tab=watched&page=2");
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `npm test -- --run src/lib/auth src/app/paths.test.ts`
Expected: FAIL — cannot resolve `@/lib/auth/currentUserId`; `paths.watchlist is not a function`.

- [ ] **Step 3: Implement**

- Move the body of `currentUserId` (`favorites.ts:25-33`) unchanged into `src/lib/auth/currentUserId.ts` as an exported function. The new file has **no** `"use server"` directive (it is a helper, not an action). `favorites.ts` imports it and drops its own copy and the now-unused `getServerSession` / `authOptions` imports.
- `src/lib/types/library.ts` holds the four types above (`MediaType` comes from `./common`); add `export * from "./library";` to `src/lib/types/index.ts`.
- `paths.watchlist` reuses the existing `withPage` helper (`paths.ts:10-11`).

- [ ] **Step 4: Run the tests**

Run: `npm test -- --run src/lib/auth src/app/paths.test.ts src/lib/actions/favorites.test.ts`
Expected: PASS, including the untouched favorites tests (their module mocks still intercept the moved helper).

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth src/lib/types src/lib/actions/favorites.ts src/app/paths.ts src/app/paths.test.ts
git commit -m "feat: share currentUserId, library types and paths.watchlist"
```

---

### Task 3: Signing up signs the user in; signing in lands on home

**Files:**
- Modify: `src/lib/actions/createAccount.ts`, `src/features/auth/CreateAccountForm.tsx`, `src/features/auth/LoginForm.tsx:36,40,105`
- Test: `src/lib/actions/createAccount.test.ts` (new)

**Interfaces:**
- Produces: `createAccount(formState: CreateAccountFormState, formData: FormData): Promise<CreateAccountFormState>` where `CreateAccountFormState = { errors: { name?: string[]; email?: string[]; password?: string[]; _form?: string[] }; success?: true }` (the interface becomes exported).

- [ ] **Step 1: Write the failing test** — mock `@/lib/db` (`user.findUnique`, `user.create`), `bcrypt` (`default: { hash: vi.fn().mockResolvedValue("hashed") }`) and `next/navigation` (`redirect: mockRedirect`). Build input with a small `form({ name, email, password })` helper returning `FormData`.

```ts
const valid = { name: "Ada Lovelace", email: "ada@example.com", password: "correct-horse" };

it("creates the user and returns success without redirecting", async () => {
  mockFindUnique.mockResolvedValue(null);
  expect(await createAccount({ errors: {} }, form(valid))).toEqual({ errors: {}, success: true });
  expect(mockCreate).toHaveBeenCalledWith({
    data: expect.objectContaining({ email: "ada@example.com", name: "Ada Lovelace", hashedPassword: "hashed" }),
  });
  expect(mockRedirect).not.toHaveBeenCalled();
});
it("returns 'Email already exists' with no success flag and creates nothing", async () => {
  mockFindUnique.mockResolvedValue({ id: "u1" });
  const result = await createAccount({ errors: {} }, form(valid));
  expect(result).toEqual({ errors: { _form: ["Email already exists"] } });
  expect(mockCreate).not.toHaveBeenCalled();
});
it("returns field errors for invalid input without touching the db", async () => {
  const result = await createAccount({ errors: {} }, form({ ...valid, password: "short" }));
  expect(result.errors.password).toEqual(["Password must be at least 8 characters long"]);
  expect(result.success).toBeUndefined();
  expect(mockFindUnique).not.toHaveBeenCalled();
});
it("returns the error message when the insert fails", async () => {
  mockFindUnique.mockResolvedValue(null);
  mockCreate.mockRejectedValue(new Error("db down"));
  expect(await createAccount({ errors: {} }, form(valid))).toEqual({ errors: { _form: ["db down"] } });
});
```

- [ ] **Step 2: Run it**

Run: `npm test -- --run src/lib/actions/createAccount.test.ts`
Expected: FAIL — the first test receives a thrown/undefined result because today's action calls `signIn` and `redirect`.

- [ ] **Step 3: Fix the action** — in `createAccount.ts` delete the `next-auth/react` import (line 9), the `signIn` call (lines 70-75), the `redirect(paths.home())` (line 92) and the two imports that become unused; return `{ errors: {}, success: true }` after the insert. Validation rules and messages are unchanged.

- [ ] **Step 4: Sign in from the form** — `CreateAccountForm.tsx` gains `"use client"` and wraps the action, because React resets the form after an action so the values must be read from the submitted `FormData`:

```tsx
async function submit(prev: CreateAccountFormState, formData: FormData): Promise<CreateAccountFormState> {
  const result = await actions.createAccount(prev, formData);
  if (!result.success) return result;
  const signedIn = await signIn("credentials", {
    email: String(formData.get("email")),
    password: String(formData.get("password")),
    redirect: false,
  });
  if (signedIn?.error) return { errors: { _form: ["Account created. Please sign in."] } };
  // Full load, not router.push: useCurrentUser caches "signed out" with staleTime Infinity.
  window.location.assign(paths.home());
  return result;
}
```

`useActionState(submit, { errors: {} })` replaces `useActionState(actions.createAccount, …)`. No markup changes.

- [ ] **Step 5: Land sign-in on home** — in `LoginForm.tsx` replace the three live `paths.profiles()` calls (lines 36, 40, 105) with `paths.home()`. Change nothing else in that file.

- [ ] **Step 6: Verify**

Run: `npm test -- --run src/lib/actions && npx tsc --noEmit && npm run lint`
Expected: all pass. The form itself is exercised end to end by Task 8's sign-up check.

- [ ] **Step 7: Commit**

```bash
git add src/lib/actions/createAccount.ts src/lib/actions/createAccount.test.ts src/features/auth
git commit -m "fix(auth): sign the user in after sign-up and land sign-in on home"
```

---

### Task 4: Account server actions

**Files:**
- Create: `src/lib/actions/account.ts`, `src/lib/actions/account.test.ts`

**Interfaces:**
- Consumes: `currentUserId()` (Task 2), `Unauthenticated` (Task 2), Prisma models (Task 1).
- Produces (`"use server"` file):
  - `updateName(input: { name: string }): Promise<{ name: string } | { error: "invalid" } | Unauthenticated>` — zod: trimmed, 1–50 characters; returns the trimmed name it stored.
  - `deleteAccount(input: { confirmEmail: string }): Promise<{ ok: true } | { error: "mismatch" } | Unauthenticated>` — compares trimmed, lower-cased `confirmEmail` with the user's stored email, then `db.user.delete({ where: { id } })`; cascades remove the rest.
  - `getLibraryCounts(): Promise<{ favorites: number; watchlist: number; watched: number; ratings: number }>` — four `count` calls in one `Promise.all`; all zeros when signed out.

- [ ] **Step 1: Write the failing tests** — mock `@/lib/auth/currentUserId` (`currentUserId: mockCurrentUserId`) and `@/lib/db` (`user.findUnique/update/delete`, `favorite.count`, `watchStatus.count`, `rating.count`).

```ts
describe("updateName", () => {
  it("returns unauthenticated without writing", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await updateName({ name: "Ada" })).toEqual({ error: "unauthenticated" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("trims and stores the name", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    expect(await updateName({ name: "  Ada  " })).toEqual({ name: "Ada" });
    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: "user1" }, data: { name: "Ada" } });
  });
  it.each(["", "   ", "x".repeat(51)])("rejects %j as invalid without writing", async (name) => {
    mockCurrentUserId.mockResolvedValue("user1");
    expect(await updateName({ name })).toEqual({ error: "invalid" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe("deleteAccount", () => {
  it("returns unauthenticated without deleting", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await deleteAccount({ confirmEmail: "ada@example.com" })).toEqual({ error: "unauthenticated" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it("returns mismatch and deletes nothing when the email differs", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "ada@example.com" });
    expect(await deleteAccount({ confirmEmail: "bob@example.com" })).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it("accepts the email in another case with surrounding spaces and deletes the user", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "Ada@Example.com" });
    expect(await deleteAccount({ confirmEmail: " ada@example.COM " })).toEqual({ ok: true });
    expect(mockDelete).toHaveBeenCalledWith({ where: { id: "user1" } });
  });
});

describe("getLibraryCounts", () => {
  it("returns zeros when signed out without querying", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getLibraryCounts()).toEqual({ favorites: 0, watchlist: 0, watched: 0, ratings: 0 });
    expect(mockFavoriteCount).not.toHaveBeenCalled();
  });
  it("counts each table for the user, splitting WatchStatus by status", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFavoriteCount.mockResolvedValue(3);
    mockWatchStatusCount.mockImplementation(({ where }) => Promise.resolve(where.status === "WATCHLIST" ? 12 : 48));
    mockRatingCount.mockResolvedValue(7);
    expect(await getLibraryCounts()).toEqual({ favorites: 3, watchlist: 12, watched: 48, ratings: 7 });
    expect(mockWatchStatusCount).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHLIST" } });
    expect(mockWatchStatusCount).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHED" } });
  });
});
```

- [ ] **Step 2: Run them** — `npm test -- --run src/lib/actions/account.test.ts` → FAIL, module not found.
- [ ] **Step 3: Implement the three actions** with the signatures above; use zod `safeParse` (invalid input is a user typo, not a programming error, so it returns rather than throws). Do not add them to the barrel `src/lib/actions/index.ts` (contract: nobody edits it); consumers import from `@/lib/actions/account`.
- [ ] **Step 4: Run them** — same command → PASS.
- [ ] **Step 5: Commit**

```bash
git add src/lib/actions/account.ts src/lib/actions/account.test.ts
git commit -m "feat(account): updateName, deleteAccount and getLibraryCounts actions"
```

---

### Task 5: Account page at `/profiles`

**Files:**
- Rewrite: `src/app/profiles/page.tsx`
- Create: `src/features/profiles/AccountView.tsx` (server), `src/features/profiles/AccountNameForm.tsx` (client), `src/features/profiles/AccountDangerZone.tsx` (client)
- Delete: `src/features/profiles/ProfileImage.tsx`; `scripts/visual/baseline/profiles-{390,768,1440}.png`
- Modify: `scripts/visual/shoot.mjs:39` (remove the `profiles` entry), `scripts/visual/baseline/manifest.json` (remove the `profiles` page object, or `diff.mjs` reports "page missing from one of the manifests"), `scripts/visual/README.md` ("20 pages" → "19 pages"), `scripts/visual/behavior.mjs` (new check 38; 33–37 already exist)

**Interfaces:**
- Consumes: `getCurrentUser()` (`src/lib/queries/apiAuth.ts`), `getLibraryCounts`, `updateName`, `deleteAccount` (Task 4), `paths.watchlist` (Task 2), `initials(name)` (`src/lib/utils.ts:48`).
- Produces: `/profiles` as the account page; `data-testid="account-count-{favorites|watchlist|watched|ratings}"` on the four count links, which Task 8's check selects.

- [ ] **Step 1: Read HeroUI docs first.** Load the `heroui-react` skill and fetch docs for `Avatar`, `Button`, `TextField`/`Input`, `AlertDialog` (or `Modal` if v3 has no `AlertDialog`) and `toast`. Use only the API those docs show; `NavbarAuthAvatar.tsx:49-58` and `AuthModal.tsx` are working in-repo examples.

- [ ] **Step 2: Write the failing signed-out check.** Append to `scripts/visual/behavior.mjs` before `await browser.close()`:

```js
await test('38. /profiles signed out redirects to /auth', D, async (page) => {
  const res = await page.request.get(base + '/profiles', { maxRedirects: 0 });
  if (res.status() !== 307) throw new Error(`expected 307, got ${res.status()}`);
  const location = res.headers()['location'] || '';
  if (!location.endsWith('/auth')) throw new Error(`redirected to ${location}`);
  return `307 -> ${location}`;
});
```

- [ ] **Step 3: Build the page.**

- `page.tsx`: server component, `export const dynamic = "force-dynamic"`, `export const metadata = buildMetadata({ title: "Account" })`, renders `<AccountView />`. No `loading.tsx`.
- `AccountView`: `const user = await getCurrentUser(); if (!user) redirect(paths.auth());` (the `FavoritesView.tsx:11-12` pattern), then `getLibraryCounts()`. Layout inside `Container` with `pt-24 lg:pt-32`:

```
 Account                                   <- raw <h1>
 (AL)  Ada Lovelace
       ada@example.com
 [ 3 Favorites ] [ 12 Watchlist ] [ 48 Watched ] [ 7 Ratings ]
 Name  [ Ada Lovelace      ] [ Save ]      <- AccountNameForm
 [ Sign out ]   [ Delete account ]         <- AccountDangerZone
```

  Avatar shows `user.image` only when it is a non-empty string, otherwise `initials(user.name)`; never the pravatar fallback. Count links: `paths.favorites()`, `paths.watchlist()`, `paths.watchlist("watched")`, `paths.watchlist("rated")`.
- `AccountNameForm({ initialName }: { initialName: string })`: `useMutation` on `updateName`; on `{ name }` invalidate the `["user"]` query (so the navbar updates) and call `router.refresh()`; on `{ error: "invalid" }` show "Name must be 1–50 characters." under the field. The input has an accessible label "Name".
- `AccountDangerZone({ email }: { email: string })`: "Sign out" calls `signOut({ callbackUrl: paths.home() })` (as `NavbarAuthAvatar.tsx:72`). "Delete account" opens a confirmation dialog titled "Delete account?" with an input labelled "Type your email to confirm"; the dialog's "Delete account" button is disabled until the typed value, trimmed and lower-cased, equals `email` lower-cased. Confirming calls `deleteAccount({ confirmEmail })`; on `{ ok: true }` call `signOut({ callbackUrl: paths.home() })` (the JWT cookie outlives the row); on `mismatch` show "That email does not match this account."

- [ ] **Step 4: Remove the old screen's traces** — delete `ProfileImage.tsx`, the three baseline PNGs, the `shoot.mjs` entry and the manifest entry; update the README count.

- [ ] **Step 5: Verify**

```bash
npx tsc --noEmit && npm run lint && npm run build
npx next start -p 3101 &   # leave running for the check
node scripts/visual/behavior.mjs http://localhost:3101 && node scripts/visual/spa-nav.mjs http://localhost:3101
```

Expected: check `38` prints `PASS … 307 -> …/auth`; checks 33 and 34 still pass; every earlier check still passes. Stop the server.

- [ ] **Step 6: Commit**

```bash
git add -A src/app/profiles src/features/profiles scripts/visual
git commit -m "feat(account): replace the profiles screen with an account page"
```

---

### Task 6: Account and Watchlist in the avatar menu

**Files:**
- Modify: `src/components/NavbarAuthAvatar.tsx:70-106`

**Interfaces:**
- Consumes: `paths.profiles()`, `paths.watchlist()`.
- Produces: menu items with ids `account` and `watchlist` and visible text "Account" and "Watchlist". Final order: "Signed in as", Account, Favorites, Watchlist, Log Out.

- [ ] **Step 1:** Load the `heroui-react` skill and read the `Dropdown` docs (check whether `Dropdown.Item` takes `href`; if it does not, keep the existing `onAction` + `router.push` approach).
- [ ] **Step 2:** Add the two `Dropdown.Item`s, copying the Favorites item's classes (`NavbarAuthAvatar.tsx:91-97`), and route `account` → `paths.profiles()`, `watchlist` → `paths.watchlist()` in `onAction`. This component renders only when signed in, so signed-out pixels cannot change. `/watchlist` 404s until sub-project 2 merges; that is expected inside the program branch.
- [ ] **Step 3:** `npx tsc --noEmit && npm run lint` → both exit 0. (Clicked through by Task 8's check.)
- [ ] **Step 4: Commit**

```bash
git add src/components/NavbarAuthAvatar.tsx
git commit -m "feat(nav): Account and Watchlist entries in the avatar menu"
```

---

### Task 7: Mount points and placeholders

**Files:**
- Create: `src/features/library/HeroLibraryControls.tsx`, `src/features/library/HeroLibraryControls.test.tsx`, `src/features/library/StatusControls.tsx`, `src/features/ratings/RatingControl.tsx`, `src/features/series/ContinueWatching.tsx`, `src/features/media/BecauseYouLiked.tsx`
- Modify: `src/features/movies/MovieDetailsView.tsx:131`, `src/features/series/SeriesDetailsView.tsx:113`, `src/app/page.tsx:34-36`

**Interfaces:**
- Consumes: `LibraryMedia` (Task 2).
- Produces (all default exports, final shapes):
  - `StatusControls(props: LibraryMedia)` and `RatingControl(props: LibraryMedia)` — `"use client"`, return `null`.
  - `ContinueWatching()` and `BecauseYouLiked()` — `async` server components, no props, return `null`.
  - `HeroLibraryControls(props: LibraryMedia)` — `"use client"`; `<div className="absolute right-[7.5rem] top-4 z-20 flex items-center gap-2 md:right-[8.5rem] md:top-8">` containing `<StatusControls {...props} />` then `<RatingControl {...props} />`. The offsets put the row's right edge 0.5rem left of the share button (share sits at `right-[4.25rem]`/`md:right-[5.25rem]` and is `size-11`).

- [ ] **Step 1: Write the failing test** (`HeroLibraryControls.test.tsx`)

```tsx
const media = { mediaType: "movie" as const, tmdbId: 969681, title: "T", posterPath: "/p.jpg" };

it("renders an empty row while the placeholders render nothing", () => {
  const { container } = render(<HeroLibraryControls {...media} />);
  expect(container.firstElementChild).not.toBeNull();
  expect(container.firstElementChild!.childElementCount).toBe(0);
  expect(container.textContent).toBe("");
});
```

Run: `npm test -- --run src/features/library` → FAIL, module not found.

- [ ] **Step 2: Create the five components** as specified above. Each placeholder carries a one-line comment naming its owner sub-project.

- [ ] **Step 3: Mount in both detail views.** Insert immediately before the share wrapper `div` (`MovieDetailsView.tsx:131`, `SeriesDetailsView.tsx:113`), without touching the share or favorite markup:

```tsx
<HeroLibraryControls mediaType="movie" tmdbId={movie.id} title={movie.title} posterPath={movie.posterPath} />
```

(`"tv"` and `show.*` in the series view.) No data fetch is added.

- [ ] **Step 4: Mount in `src/app/page.tsx`.** Inside the `Container`, before the `TrendingRow` `Suspense` (line 34):

```tsx
<Suspense fallback={null}><ContinueWatching /></Suspense>
<Suspense fallback={null}><BecauseYouLiked /></Suspense>
```

Neither emits DOM, so the `gap-12` column is unchanged.

- [ ] **Step 5: Verify**

Run: `npm test -- --run src/features/library && npx tsc --noEmit && npm run lint`
Expected: PASS, 0, 0.

- [ ] **Step 6: Commit**

```bash
git add src/features/library src/features/ratings src/features/series/ContinueWatching.tsx src/features/media/BecauseYouLiked.tsx src/features/movies/MovieDetailsView.tsx src/features/series/SeriesDetailsView.tsx src/app/page.tsx
git commit -m "feat: wire the Your Library mount points with null placeholders"
```

---

### Task 8: Signed-in harness

**Files:**
- Create: `scripts/visual/seed-e2e-user.mjs`, `scripts/visual/signed-in.mjs`, `scripts/visual/signed-in/account.mjs`
- Modify: `.gitignore` (add `.env.e2e`), `package.json` (one script), `scripts/visual/README.md` (a "Signed-in checks" section)

**Interfaces:**
- Produces:
  - npm script `"visual:signed-in": "node --env-file=.env scripts/visual/seed-e2e-user.mjs && node scripts/visual/signed-in.mjs"`; usage `npm run visual:signed-in -- [baseUrl=http://localhost:3100]`.
  - Module contract for every `scripts/visual/signed-in/*.mjs`: `export default async function ({ page, base, test })`.
    - `page`: one Playwright page, already signed in as the seeded user, 1440×900.
    - `base`: base URL string.
    - `test(name: string, fn: (page) => Promise<string | void>)` or `test(name, viewport: { width, height }, fn)`: runs `fn` on that same page (viewport reset to 1440×900 unless one is given), records PASS/FAIL with console errors in `behavior.mjs`'s format (`behavior.mjs:9-27`). A thrown error is a FAIL; the returned string is the detail.
  - Modules run in filename order. The runner exits 1 if any check fails.
  - Each worktree seeds its own user on first run; `.env.e2e` is never copied or committed.

- [ ] **Step 1: Ignore the credentials file first**

Add `.env.e2e` under "local env files" in `.gitignore`. Verify: `git check-ignore .env.e2e` prints `.env.e2e`.

- [ ] **Step 2: Write `seed-e2e-user.mjs`**

- Exits 1 with `refusing to seed: NEON_BRANCH is not your-library-dev` unless `process.env.NEON_BRANCH === "your-library-dev"` (this is what keeps a known-password user out of production).
- If `.env.e2e` (repo root, resolved from `import.meta.url`) is missing, creates it with mode `0o600`: `E2E_EMAIL=e2e-<8 hex chars>@example.invalid` and `E2E_PASSWORD=<crypto.randomBytes(24).toString("base64url")>`.
- Upserts the user by email through `@prisma/client` (resolved from the root `node_modules`): `name: "E2E Tester"`, `hashedPassword` = bcrypt hash (cost 10), `image: ""`, `emailVerified: new Date()`.
- Prints exactly `e2e user ready` and nothing else — never the email or password.

Verify the guard: `NEON_BRANCH= node scripts/visual/seed-e2e-user.mjs; echo $?` → the refusal line and `1`, and no `.env.e2e` is created.

- [ ] **Step 3: Write `signed-in.mjs`**

- Reads `.env.e2e`; if missing, exits 1 with `missing .env.e2e — run npm run visual:signed-in`.
- Signs in through the UI: `/auth`, fill the "Email" and "Password" fields, press "Login", wait for `pathname === "/"`. This is recorded as check `0. seeded user signs in and lands on /`. **The sign-in step catches its own errors and records the fixed detail `sign-in failed`** — Playwright's error text includes the arguments of `fill()`, which would print the password.
- Imports every `scripts/visual/signed-in/*.mjs` (sorted, via `pathToFileURL`), calls each default export with `{ page, base, test }`, prints results as the tail of `behavior.mjs` does (the loop after `await browser.close()`), then `process.exit(failed ? 1 : 0)`.

- [ ] **Step 4: Write `signed-in/account.mjs`** — five checks:

| Name | Assertions |
|---|---|
| `account: page shows the seeded user` | `/profiles` returns 200; `h1` text is `Account`; "E2E Tester" visible; the four `data-testid="account-count-*"` links have hrefs `/favorites`, `/watchlist`, `/watchlist?tab=watched`, `/watchlist?tab=rated`; `main img[src=""]` count is 0 and the text `ET` (initials) is visible |
| `account: name edit persists` | set Name to `E2E Renamed`, Save, reload → field value `E2E Renamed`; then restore `E2E Tester` and reload → restored |
| `account: delete stays locked until the email is typed` | open "Delete account"; the dialog's confirm button is disabled; type `nope@example.invalid` → still disabled; press Escape → dialog closed; `/profiles` still returns 200 |
| `account: avatar menu has Account and Watchlist` | on `/`, open the avatar menu; menu items "Account" and "Watchlist" exist; choosing "Account" lands on `/profiles` |
| `account: sign-up signs in, delete signs out` | in a **new signed-out browser context**: on `/auth` switch to "Create account", submit name `E2E Signup`, a fresh `e2e-signup-<hex>@example.invalid` and a random password → URL becomes `/` and the navbar shows the avatar, not "Sign In"; go to `/profiles`, delete the account by typing that email → URL becomes `/` and "Sign In" is back; requesting `/profiles` with `maxRedirects: 0` is 307. Catch errors around the `fill` calls and rethrow a fixed message. Close the context |

- [ ] **Step 5: Run it**

```bash
npm run build && (npx next start -p 3101 &) && sleep 5
npm run visual:signed-in -- http://localhost:3101
```

Expected: `e2e user ready`, then six `PASS` lines (`0.` plus the five above), `6/6`, exit code 0. `git status --short` does not list `.env.e2e`. Stop the server.

- [ ] **Step 6: Commit**

```bash
git add .gitignore package.json scripts/visual/seed-e2e-user.mjs scripts/visual/signed-in.mjs scripts/visual/signed-in scripts/visual/README.md
git commit -m "test: signed-in behavior harness with a seeded test user"
```

---

### Task 9: CI

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 1: Write the workflow**

```yaml
name: CI
on:
  push:
  pull_request:
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
jobs:
  check:
    runs-on: ubuntu-latest
    env:
      # Placeholders, not secrets: nothing in this job talks to a real service.
      DATABASE_URL: postgresql://ci:ci@localhost:5432/ci
      DATABASE_URL_UNPOOLED: postgresql://ci:ci@localhost:5432/ci
      NEXTAUTH_SECRET: ci-placeholder
      GITHUB_ID: ci-placeholder
      GITHUB_SECRET: ci-placeholder
      GOOGLE_CLIENT_ID: ci-placeholder
      GOOGLE_CLIENT_SECRET: ci-placeholder
      TMDB_API_KEY: ci-placeholder
      TMBD_BASE_URL: https://api.themoviedb.org/3
      TMBD_IMAGE_BASE_URL: https://image.tmdb.org/t/p
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx prisma generate
      - run: npm run lint
      - run: npx next typegen
      - run: npx tsc --noEmit
      - run: npm test -- --run
      - run: npm run build
```

`next typegen` is there because `next-env.d.ts` is gitignored and `tsc` needs it. `sitemap.ts` is the only build-time TMDB call and already degrades to the static routes when the fetch fails.

- [ ] **Step 2: Reproduce CI locally in a checkout with no `.env`**

```bash
git add .github && git commit -m "ci: lint, typecheck, test and build on every push"
ci="$TMPDIR/ww-ci" && git worktree add --detach "$ci" HEAD && cd "$ci"
export DATABASE_URL=postgresql://ci:ci@localhost:5432/ci DATABASE_URL_UNPOOLED=postgresql://ci:ci@localhost:5432/ci NEXTAUTH_SECRET=ci-placeholder GITHUB_ID=ci-placeholder GITHUB_SECRET=ci-placeholder GOOGLE_CLIENT_ID=ci-placeholder GOOGLE_CLIENT_SECRET=ci-placeholder TMDB_API_KEY=ci-placeholder TMBD_BASE_URL=https://api.themoviedb.org/3 TMBD_IMAGE_BASE_URL=https://image.tmdb.org/t/p
npm ci && npx prisma generate && npm run lint && npx next typegen && npx tsc --noEmit && npm test -- --run && npm run build
```

Expected: every command exits 0. If `next typegen` is not a command in this Next version, delete that step and move `npm run build` above `npx tsc --noEmit` (the build writes `next-env.d.ts`). If a route fails to prerender for want of real data, that route is the bug — fix it to degrade as `sitemap.ts` does; do not add secrets. Amend the commit with any change, then `cd - && git worktree remove --force "$ci"`.

---

### Task 10: `CLAUDE.md`

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Edit.**
  - Remove the `createAccount.ts` bullet under "Known quirks" (`CLAUDE.md:120`) and the "Creating an account does not sign the user in…" bullet under "Database" (`CLAUDE.md:112`).
  - Commands: add `npm run visual:signed-in -- [baseUrl]` ("seeds the test user on the Neon dev branch, then runs `scripts/visual/signed-in/*.mjs` signed in; credentials live in gitignored `.env.e2e` and are never printed").
  - Layout: `/profiles` is the account page (`features/profiles/AccountView.tsx`; `force-dynamic`; signed out → redirect to `/auth`; no `loading.tsx`); `paths.watchlist(tab?, page?)`; `features/library/HeroLibraryControls.tsx` and the four placeholders with their owners; the avatar menu's Account and Watchlist items; `ContinueWatching` and `BecauseYouLiked` mounted above `TrendingRow` in `app/page.tsx`.
  - Data flow: `currentUserId()` lives in `src/lib/auth/currentUserId.ts` and every action uses it; `src/lib/actions/account.ts` and its three actions; sign-up now signs in from the client (`CreateAccountForm` calls `signIn("credentials")` after `createAccount` returns `success`, then does a full load of `/` because `useCurrentUser` caches with `staleTime: Infinity`); `deleteAccount` relies on `onDelete: Cascade` and the client signs out afterwards.
  - Database: development uses Neon branch `your-library-dev` (`.env` carries `NEON_BRANCH=your-library-dev`, which the seed script requires); the four new tables and `WatchState`; the Rating `CHECK` lives only in migration SQL; production still needs `npx prisma migrate deploy` before `main` is pushed.
  - Add a short "CI" note: `.github/workflows/ci.yml` runs with placeholder env values and no repository secrets.
  - Correct the Layout line that says `getCurrentUser()` "redirects to `/auth`": it returns `null` when signed out and callers redirect.
- [ ] **Step 2: Commit** — `git add CLAUDE.md && git commit -m "docs: document the Your Library foundation"`

---

### Task 11: Full verification, merge and push

- [ ] **Step 1: Static checks**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```

Expected: all four exit 0; Vitest reports 0 failed.

- [ ] **Step 2: Harness, against the production build**

```bash
(npx next start -p 3101 &) && sleep 5
node scripts/visual/behavior.mjs http://localhost:3101 && node scripts/visual/spa-nav.mjs http://localhost:3101
npm run visual:signed-in -- http://localhost:3101
npm run visual:shoot -- scripts/visual/out/yl-1 http://localhost:3101
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/yl-1 scripts/visual/out/yl-1-report
```

Expected: every behavior check passes, including 33, 34 and 38, and the spa-nav checks; signed-in prints `6/6`; `shoot` captures 19 pages with 0 errors and no `profiles-*` file; the diff reports no page missing on either side and no change beyond the live-data drift `scripts/visual/README.md` describes. Open the HTML report and confirm the detail pages (`movies-969681`, `series-51025`, `movies-634649`) and `home` are unchanged at all three widths — those are the pages this sub-project mounted into. Stop the server.

- [ ] **Step 3: Confirm the baseline change is only the removed profiles shots**

```bash
git diff --stat program/your-library...HEAD -- scripts/visual/baseline
```

Expected: exactly four paths — three deleted `profiles-*.png` and `manifest.json`.

- [ ] **Step 4: Confirm no secret is tracked**

```bash
git ls-files | grep -E '^\.env'; echo "scan done"
```

Expected: only `scan done`.

- [ ] **Step 5: Merge into the program branch and push** (the user approved this push)

```bash
cd ../.. && git checkout program/your-library && git merge --no-ff feat/yl-1-foundation -m "Merge feat/yl-1-foundation: account basics and foundation"
git push -u origin program/your-library
```

- [ ] **Step 6: Confirm CI is green**

```bash
gh run watch "$(gh run list --branch program/your-library --workflow CI --limit 1 --json databaseId -q '.[0].databaseId')" --exit-status
```

Expected: exit 0, conclusion `success`. If it fails, read `gh run view --log-failed`, fix on `feat/yl-1-foundation`, re-merge and push; do not add repository secrets.
