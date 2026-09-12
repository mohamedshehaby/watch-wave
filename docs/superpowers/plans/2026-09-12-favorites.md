# Favorites Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a signed-in user favorite a movie or series from its detail page (and, optionally, any `MediaCard`), see them on `/favorites`, and be redirected to sign in when they try to favorite while signed out — backed by a new `Favorite` Mongo collection, zod-validated server actions, and an optimistic React Query button.

**Architecture:** `prisma/schema.prisma` gets a `Favorite` model (unique per user/media/tmdbId) and drops the unused `User.favoriteIds` field and the unused `Movie` model. `lib/actions/favorites.ts` (`"use server"`) reads the NextAuth session server-side and exposes `toggleFavorite`, `getFavorites`, `getFavoriteKeys`. UI lives in `features/favorites/`: `FavoriteButton` (client, optimistic heart toggle, opens `AuthModal` — fleshed out from its current empty stub — when signed out), `DetailFavoriteButton` (client wrapper, absolutely positioned over the billboard), `FavoritesGrid` (server, resolves TMDB details for each saved id in parallel with `Promise.allSettled`), `FavoritesView` (server, session-gated). Route `app/favorites/{page,loading,error}.tsx` is `force-dynamic`. `MediaCard`/`MediaGrid` get a new optional prop each so the heart overlay is available anywhere without touching existing call sites.

**Tech Stack:** Next 16 App Router, React 19, TypeScript 5.9, Prisma 6 + MongoDB, NextAuth v4, TanStack React Query 5, Zod 4, HeroUI v3 (Modal), react-icons/fa6, Vitest + RTL, Playwright harness in `scripts/visual/`. No new npm dependencies: `@tanstack/react-query`, `zod`, `react-icons`, `@heroui/react` are already installed.

**Spec:** `docs/superpowers/specs/2026-09-11-media-domains-design.md` — section 2 row 7 (Favorites), section 3.2 (`features/favorites`, `lib/actions/favorites.ts`), section 4 row `/favorites`, section 5 (data model, server actions, UI binding), section 6 (dynamic pages), section 7 (tests), section 8 (risks).

## Global Constraints

- This is sub-project 7, the **last** one. Branch off `main` only after sub-projects 4 (detail enrichment), 5 (search) and 6 (genre browse) have merged: `git checkout -b feat/favorites main`. Never commit to `main`.
- Project path contains a space: always quote `"/Users/moshehaby/Projects/Next JS/watch-wave"`.
- `MediaType` is `"movie" | "tv"`. Every internal href comes from `src/app/paths.ts` (`paths.favorites()` already exists — do not add paths).
- `db push` is the **only** destructive step in this plan (it drops `User.favoriteIds` and the `Movie` model from the MongoDB schema shape). Task 1 gates it behind a script that fails the task if any user has a non-empty `favoriteIds` — stop and report if it does; do not force past that check.
- Nothing outside `src/lib/tmdb` imports `src/lib/tmdb/types.raw.ts` — unaffected by this plan (no new TMDB endpoints are added; favorites reuses `getMovieDetails`/`getTvShowDetails`).
- `MovieDetailsView.tsx` and `SeriesDetailsView.tsx` are shared files last touched by sub-projects 4 and 6 (which insert `Suspense` blocks inside `Container`, and — for 6 — a `GenreChips` block as the first child of `Container`). This plan does **not** touch `Container`'s children at all: it only wraps the existing `<Billboard .../>` line in a new `relative` sibling `<div>` so a heart button can sit on top of it. Quote the neighbouring lines before editing (Task 5) and do not reorder or touch anything inside `Container`.
- `src/components/Navbar.tsx` is owned by sub-project 5 (search) and is not touched here. `src/components/NavbarAuthAvatar.tsx` is untouched by every other sub-project — Task 6 adds one dropdown item there.
- `src/features/media/MediaCard.tsx` and `MediaGrid.tsx` are untouched by every other sub-project. Task 5 adds one optional prop to each; when the caller omits it, output is byte-identical to before (no visual regression on any existing page).
- HeroUI v3 component used: `Modal` (for `AuthModal`, currently an empty stub). Check `mcp__heroui-react__get_component_docs('modal')` before writing Task 3 — do not write its API from memory.
- `scripts/visual/behavior.mjs`: read the file at Task 6 time to find the current last check number `N` (expected `18`: the `12` on `main` today plus 2 each from enrichment, search, genre browse). This plan's two new checks are numbered `N+1` and `N+2` (expected `19` and `20`), signed-out only — no credentials exist in the harness.
- Commit after every task with the message given; trailer on every commit:
  ```
  Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Tasks 4, 5, 6 also `npm run build`. Stage explicit paths only; verify `git show --stat HEAD`.
- Never `git reset`, `git rebase`, or `git commit --amend`.
- `.env` confirmed to contain `DATABASE_URL` (checked via `cut -d= -f1 .env`; also `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY`, `NEXTAUTH_SECRET`, `GITHUB_ID`, `GITHUB_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_JWT_SECRET`).
- Fixed ids for the harness: movie `969681`, series `51025`.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `prisma/schema.prisma` | `Favorite` model, drop `User.favoriteIds` and `Movie` | 1 |
| `src/lib/actions/favorites.ts`, `favorites.test.ts` | `toggleFavorite`, `getFavorites`, `getFavoriteKeys` | 2 |
| `src/lib/actions/index.ts` | barrel export | 2 |
| `src/features/auth/AuthModal.tsx` | flesh out the empty stub into a real HeroUI `Modal` wrapping `AuthForm` | 3 |
| `src/features/favorites/FavoriteButton.tsx`, `FavoriteButton.test.tsx` | optimistic heart toggle, opens `AuthModal` when signed out | 3 |
| `src/features/favorites/FavoritesGrid.tsx` | resolves TMDB details for saved ids in parallel, empty state | 4 |
| `src/features/favorites/FavoritesView.tsx` | session gate, composition | 4 |
| `src/app/favorites/page.tsx`, `loading.tsx`, `error.tsx` | route, `force-dynamic` | 4 |
| `src/features/favorites/DetailFavoriteButton.tsx` | absolutely positioned wrapper over the billboard | 5 |
| `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx` | wrap `<Billboard/>`, add the heart | 5 |
| `src/features/media/MediaCard.tsx`, `MediaCard.test.tsx`, `MediaGrid.tsx` | optional `initialIsFavorite` / `favoriteKeys` plumbing | 5 |
| `src/components/NavbarAuthAvatar.tsx` | "Favorites" dropdown item | 6 |
| `scripts/visual/shoot.mjs`, `behavior.mjs`, `README.md`, `baseline/*` | signed-out favorites page, 2 behavior checks, re-baseline the heart | 6 |
| `CLAUDE.md` | routes, layout, data-flow note | 7 |

---

### Task 1: `Favorite` model, drop `favoriteIds` and `Movie`

**Files:**
- Modify: `prisma/schema.prisma`

**Interfaces:**
- Produces (Prisma models):
  ```prisma
  model Favorite {
    id         String   @id @default(auto()) @map("_id") @db.ObjectId
    userId     String   @db.ObjectId
    mediaType  String
    tmdbId     Int
    title      String
    posterPath String?
    createdAt  DateTime @default(now())
    user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

    @@unique([userId, mediaType, tmdbId])
    @@index([userId, createdAt])
  }
  ```
  `User` gains `favorites Favorite[]`. Generated client accessor: `db.favorite`, composite key `userId_mediaType_tmdbId`.

- [ ] **Step 1: Confirm no application code depends on what is being dropped**

```bash
grep -rn "favoriteIds" src prisma
grep -rn "PrismaClient\|from \"@prisma/client\"" src
```
Expected: `favoriteIds` only appears in `prisma/schema.prisma` (the field about to be dropped); the `@prisma/client` imports are `PrismaClient` (`src/lib/db/index.ts`) and `User` (`src/lib/queries/apiAuth.ts`, `src/lib/actions/createAccount.ts`) — no import of a `Movie` type anywhere. If either grep turns up a real usage, stop and report instead of proceeding.

- [ ] **Step 2: Regenerate the client against the current schema, then check `favoriteIds` is empty for every user**

```bash
npx prisma generate
node -e '
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
(async () => {
  const nonEmpty = await db.user.findMany({ where: { favoriteIds: { isEmpty: false } } });
  if (nonEmpty.length > 0) {
    console.error(
      "STOP: favoriteIds is non-empty for " + nonEmpty.length + " user(s): " +
      nonEmpty.map((u) => u.id).join(", "),
    );
    process.exitCode = 1;
  } else {
    console.log("favoriteIds is empty for all users, safe to drop");
  }
  await db.$disconnect();
})();
'
```
Expected: `favoriteIds is empty for all users, safe to drop`, exit code 0. **If this prints STOP, do not proceed with this task — report the finding instead.**

- [ ] **Step 3: Edit the schema**

In `prisma/schema.prisma`, the `User` model currently reads:
```prisma
model User {
  id             String    @id @default(auto()) @map("_id") @db.ObjectId
  name           String
  image          String?
  email          String?   @unique
  emailVerified  DateTime?
  hashedPassword String?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt
  sessions       Session[]
  accounts       Account[]
  favoriteIds    String[]  @db.ObjectId
}
```
Replace the last line and close the model:
```prisma
model User {
  id             String    @id @default(auto()) @map("_id") @db.ObjectId
  name           String
  image          String?
  email          String?   @unique
  emailVerified  DateTime?
  hashedPassword String?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt
  sessions       Session[]
  accounts       Account[]
  favorites      Favorite[]
}
```

The file ends with:
```prisma
model Movie {
  id           String @id @default(auto()) @map("_id") @db.ObjectId
  title        String
  description  String
  videoUrl     String
  thumbnailUrl String
  genre        String
  duration     String
}
```
Delete this `Movie` model entirely and replace it with:
```prisma
model Favorite {
  id         String   @id @default(auto()) @map("_id") @db.ObjectId
  userId     String   @db.ObjectId
  mediaType  String
  tmdbId     Int
  title      String
  posterPath String?
  createdAt  DateTime @default(now())
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, mediaType, tmdbId])
  @@index([userId, createdAt])
}
```

- [ ] **Step 4: Push the schema and regenerate**

```bash
npx prisma db push
npx prisma generate
```
Expected: `db push` reports the schema is in sync (Mongo has no migration files; this is the repo's only way to apply schema changes). No data loss warning about `favoriteIds` beyond the field simply no longer being read (Mongo is schemaless; documents keep any old `favoriteIds` array, but nothing in the app reads it after this commit).

- [ ] **Step 5: Verify**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
```
Expected: all pass (no source file references the removed field/model yet, per Step 1).

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma
git commit -m "$(cat <<'EOF'
feat(db): add Favorite model, drop unused favoriteIds and Movie

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 2: `lib/actions/favorites.ts`

**Files:**
- Create: `src/lib/actions/favorites.ts`, `src/lib/actions/favorites.test.ts`
- Modify: `src/lib/actions/index.ts`

**Interfaces:**
- Consumes: `db` (`@/lib/db`), `getServerSession` (`next-auth`), `authOptions` (`@/lib/auth/authOptions`), `Favorite` (`@prisma/client`).
- Produces:
  ```ts
  // @/lib/actions/favorites
  export interface ToggleFavoriteInput {
    mediaType: "movie" | "tv";
    tmdbId: number;
    title: string;
    posterPath: string | null;
  }
  export type ToggleFavoriteResult = { isFavorite: boolean } | { error: "unauthenticated" };
  export async function toggleFavorite(input: ToggleFavoriteInput): Promise<ToggleFavoriteResult>
  export async function getFavorites(): Promise<Favorite[]>          // newest first, [] when signed out
  export async function getFavoriteKeys(): Promise<string[]>          // ["movie:123", "tv:456"]
  ```

- [ ] **Step 1: Write the failing test**

`src/lib/actions/favorites.test.ts`:
```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetServerSession,
  mockFindUniqueUser,
  mockFindUniqueFavorite,
  mockCreateFavorite,
  mockDeleteFavorite,
  mockFindManyFavorite,
} = vi.hoisted(() => ({
  mockGetServerSession: vi.fn(),
  mockFindUniqueUser: vi.fn(),
  mockFindUniqueFavorite: vi.fn(),
  mockCreateFavorite: vi.fn(),
  mockDeleteFavorite: vi.fn(),
  mockFindManyFavorite: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: mockGetServerSession }));
vi.mock("@/lib/auth/authOptions", () => ({ authOptions: {} }));
vi.mock("@/lib/db", () => ({
  default: {
    user: { findUnique: mockFindUniqueUser },
    favorite: {
      findUnique: mockFindUniqueFavorite,
      create: mockCreateFavorite,
      delete: mockDeleteFavorite,
      findMany: mockFindManyFavorite,
    },
  },
}));

import { getFavoriteKeys, getFavorites, toggleFavorite } from "@/lib/actions/favorites";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("toggleFavorite", () => {
  it("returns { error: unauthenticated } when there is no session, without touching the db", async () => {
    mockGetServerSession.mockResolvedValue(null);
    const result = await toggleFavorite({ mediaType: "movie", tmdbId: 969681, title: "T", posterPath: null });
    expect(result).toEqual({ error: "unauthenticated" });
    expect(mockFindUniqueFavorite).not.toHaveBeenCalled();
  });

  it("creates a favorite and returns isFavorite: true when none exists", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue(null);
    const result = await toggleFavorite({ mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" });
    expect(result).toEqual({ isFavorite: true });
    expect(mockCreateFavorite).toHaveBeenCalledWith({
      data: { userId: "user1", mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" },
    });
    expect(mockDeleteFavorite).not.toHaveBeenCalled();
  });

  it("deletes an existing favorite and returns isFavorite: false", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue({ id: "fav1" });
    const result = await toggleFavorite({ mediaType: "tv", tmdbId: 51025, title: "S", posterPath: null });
    expect(result).toEqual({ isFavorite: false });
    expect(mockDeleteFavorite).toHaveBeenCalledWith({ where: { id: "fav1" } });
    expect(mockCreateFavorite).not.toHaveBeenCalled();
  });

  it("looks the existing row up by the userId/mediaType/tmdbId composite key", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue(null);
    await toggleFavorite({ mediaType: "movie", tmdbId: 969681, title: "T", posterPath: null });
    expect(mockFindUniqueFavorite).toHaveBeenCalledWith({
      where: { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 969681 } },
    });
  });

  it("rejects an invalid tmdbId", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    await expect(
      toggleFavorite({ mediaType: "movie", tmdbId: -1, title: "T", posterPath: null }),
    ).rejects.toThrow();
  });

  it("rejects an empty title", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    await expect(
      toggleFavorite({ mediaType: "movie", tmdbId: 1, title: "", posterPath: null }),
    ).rejects.toThrow();
  });
});

describe("getFavorites", () => {
  it("returns [] when signed out, without touching the db", async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect(await getFavorites()).toEqual([]);
    expect(mockFindManyFavorite).not.toHaveBeenCalled();
  });

  it("returns the user's favorites newest first", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    const rows = [{ id: "1", mediaType: "movie", tmdbId: 969681 }];
    mockFindManyFavorite.mockResolvedValue(rows);
    expect(await getFavorites()).toBe(rows);
    expect(mockFindManyFavorite).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: { createdAt: "desc" },
    });
  });
});

describe("getFavoriteKeys", () => {
  it("returns [] when signed out", async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect(await getFavoriteKeys()).toEqual([]);
  });

  it("maps rows to mediaType:tmdbId strings", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindManyFavorite.mockResolvedValue([
      { mediaType: "movie", tmdbId: 969681 },
      { mediaType: "tv", tmdbId: 51025 },
    ]);
    expect(await getFavoriteKeys()).toEqual(["movie:969681", "tv:51025"]);
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/lib/actions/favorites.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `favorites.ts`**

```ts
"use server";

import { z } from "zod";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/authOptions";
import db from "@/lib/db";
import type { Favorite } from "@prisma/client";

const toggleFavoriteSchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.number().int().positive(),
  title: z.string().min(1),
  posterPath: z.string().nullable(),
});

export interface ToggleFavoriteInput {
  mediaType: "movie" | "tv";
  tmdbId: number;
  title: string;
  posterPath: string | null;
}

export type ToggleFavoriteResult = { isFavorite: boolean } | { error: "unauthenticated" };

async function currentUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const user = await db.user.findUnique({
    where: { email: session.user.email },
    select: { id: true },
  });
  return user?.id ?? null;
}

export async function toggleFavorite(input: ToggleFavoriteInput): Promise<ToggleFavoriteResult> {
  const parsed = toggleFavoriteSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  const existing = await db.favorite.findUnique({
    where: {
      userId_mediaType_tmdbId: {
        userId,
        mediaType: parsed.mediaType,
        tmdbId: parsed.tmdbId,
      },
    },
  });

  if (existing) {
    await db.favorite.delete({ where: { id: existing.id } });
    return { isFavorite: false };
  }

  await db.favorite.create({
    data: {
      userId,
      mediaType: parsed.mediaType,
      tmdbId: parsed.tmdbId,
      title: parsed.title,
      posterPath: parsed.posterPath,
    },
  });
  return { isFavorite: true };
}

export async function getFavorites(): Promise<Favorite[]> {
  const userId = await currentUserId();
  if (!userId) return [];
  return db.favorite.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function getFavoriteKeys(): Promise<string[]> {
  const favorites = await getFavorites();
  return favorites.map((favorite) => `${favorite.mediaType}:${favorite.tmdbId}`);
}
```

- [ ] **Step 4: Barrel export**

`src/lib/actions/index.ts` currently:
```ts
export { createAccount } from "@/lib/actions/createAccount";
```
Add a line:
```ts
export { createAccount } from "@/lib/actions/createAccount";
export { getFavoriteKeys, getFavorites, toggleFavorite } from "@/lib/actions/favorites";
```

- [ ] **Step 5: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/lib/actions/favorites.ts src/lib/actions/favorites.test.ts src/lib/actions/index.ts
git commit -m "$(cat <<'EOF'
feat(favorites): toggleFavorite, getFavorites, getFavoriteKeys server actions

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 3: `AuthModal` and `FavoriteButton`

**Files:**
- Modify: `src/features/auth/AuthModal.tsx`
- Create: `src/features/favorites/FavoriteButton.tsx`, `src/features/favorites/FavoriteButton.test.tsx`

**Interfaces:**
- Consumes: `toggleFavorite` (Task 2), `AuthForm` (existing), `MediaType` (`@/lib/types`), `useMutation` (`@tanstack/react-query`), `FaHeart`/`FaRegHeart` (`react-icons/fa6`), `cn` (`@/lib/utils`).
- Produces:
  ```tsx
  <AuthModal isOpen={boolean} onOpenChange={(isOpen: boolean) => void} />   // "use client"
  <FavoriteButton
    mediaType={"movie" | "tv"}
    tmdbId={number}
    title={string}
    posterPath={string | null}
    initialIsFavorite={boolean}
    size?={"sm" | "md"}
  />   // "use client"; aria-pressed, aria-label "Add to favorites"/"Remove from favorites"
  ```

- [ ] **Step 1: Check the HeroUI Modal docs**

Run `mcp__heroui-react__get_component_docs('modal')` and confirm the compound-component shape (`Modal`, `Modal.Content` or equivalent), the `isOpen`/`onOpenChange` control props, and whether it renders `role="dialog"` (needed for the Task 6 behavior check). Adjust Step 2 below to the documented API if it differs from what is shown here — do not write the API from memory.

- [ ] **Step 2: Flesh out `AuthModal.tsx`**

Current file (a stub, unused anywhere):
```tsx
import React from "react";

function AuthModal() {
  return <div></div>;
}

export default AuthModal;
```
Replace with:
```tsx
"use client";
import React from "react";
import { Modal } from "@heroui/react";
import AuthForm from "@/features/auth/AuthForm";

interface AuthModalProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

function AuthModal({ isOpen, onOpenChange }: AuthModalProps) {
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Content className="border-none bg-transparent p-0 shadow-none">
        <AuthForm />
      </Modal.Content>
    </Modal>
  );
}

export default AuthModal;
```
(`AuthForm` already carries its own `bg-black/70` panel styling designed for an overlay, so the modal content wrapper stays transparent.)

- [ ] **Step 3: Write the failing `FavoriteButton` test**

`src/features/favorites/FavoriteButton.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FavoriteButton from "@/features/favorites/FavoriteButton";
import { toggleFavorite } from "@/lib/actions/favorites";

vi.mock("@/lib/actions/favorites", () => ({ toggleFavorite: vi.fn() }));
vi.mock("@/features/auth/AuthModal", () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-testid="auth-modal" /> : null),
}));

const mockToggle = vi.mocked(toggleFavorite);

function renderButton(overrides: Partial<React.ComponentProps<typeof FavoriteButton>> = {}) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <FavoriteButton
        mediaType="movie"
        tmdbId={969681}
        title="Test Movie"
        posterPath={null}
        initialIsFavorite={false}
        {...overrides}
      />
    </QueryClientProvider>,
  );
}

describe("FavoriteButton", () => {
  it("renders the initial state with correct aria attributes", () => {
    renderButton();
    expect(screen.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reflects an initial favorite as pressed", () => {
    renderButton({ initialIsFavorite: true });
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toHaveAttribute("aria-pressed", "true");
  });

  it("optimistically toggles on click and confirms on success", async () => {
    mockToggle.mockResolvedValue({ isFavorite: true });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(mockToggle).toHaveBeenCalledWith({
        mediaType: "movie", tmdbId: 969681, title: "Test Movie", posterPath: null,
      }),
    );
  });

  it("rolls back and opens the auth modal when unauthenticated", async () => {
    mockToggle.mockResolvedValue({ error: "unauthenticated" });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    await waitFor(() => expect(screen.getByTestId("auth-modal")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false");
  });

  it("rolls back on a rejected mutation", async () => {
    mockToggle.mockRejectedValue(new Error("network error"));
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false"),
    );
  });
});
```

- [ ] **Step 4: Run, expect failure**

Run: `npm test -- --run src/features/favorites`
Expected: FAIL, module not found.

- [ ] **Step 5: Implement `FavoriteButton.tsx`**

```tsx
"use client";
import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FaHeart, FaRegHeart } from "react-icons/fa6";
import { cn } from "@/lib/utils";
import { toggleFavorite } from "@/lib/actions/favorites";
import AuthModal from "@/features/auth/AuthModal";
import type { MediaType } from "@/lib/types";

interface FavoriteButtonProps {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  initialIsFavorite: boolean;
  size?: "sm" | "md";
}

const SIZE_CLASSES: Record<NonNullable<FavoriteButtonProps["size"]>, string> = {
  sm: "size-8 text-base",
  md: "size-11 text-xl",
};

interface MutationContext {
  previous: boolean;
}

function FavoriteButton({
  mediaType, tmdbId, title, posterPath, initialIsFavorite, size = "sm",
}: FavoriteButtonProps) {
  const [isFavorite, setIsFavorite] = useState(initialIsFavorite);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const { mutate, isPending } = useMutation({
    mutationKey: ["favorites"],
    mutationFn: () => toggleFavorite({ mediaType, tmdbId, title, posterPath }),
    onMutate: (): MutationContext => {
      const previous = isFavorite;
      setIsFavorite(!previous);
      return { previous };
    },
    onSuccess: (result, _vars, context) => {
      if ("error" in result) {
        setIsFavorite(context.previous);
        setIsAuthModalOpen(true);
        return;
      }
      setIsFavorite(result.isFavorite);
    },
    onError: (_error, _vars, context) => {
      if (context) setIsFavorite(context.previous);
    },
  });

  const label = isFavorite ? "Remove from favorites" : "Add to favorites";

  return (
    <>
      <button
        type="button"
        aria-pressed={isFavorite}
        aria-label={label}
        disabled={isPending}
        onClick={() => mutate()}
        className={cn(
          "flex items-center justify-center rounded-full bg-black/50 text-white transition hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-70",
          SIZE_CLASSES[size],
        )}
      >
        {isFavorite ? <FaHeart className="text-accent" /> : <FaRegHeart />}
      </button>
      <AuthModal isOpen={isAuthModalOpen} onOpenChange={setIsAuthModalOpen} />
    </>
  );
}

export default FavoriteButton;
```

- [ ] **Step 6: Run tests, lint, tsc; commit**

```bash
git add src/features/auth/AuthModal.tsx src/features/favorites/FavoriteButton.tsx src/features/favorites/FavoriteButton.test.tsx
git commit -m "$(cat <<'EOF'
feat(favorites): FavoriteButton with optimistic toggle and an auth modal

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 4: `FavoritesGrid`, `FavoritesView`, and the `/favorites` route

**Files:**
- Create: `src/features/favorites/FavoritesGrid.tsx`, `src/features/favorites/FavoritesView.tsx`, `src/app/favorites/page.tsx`, `src/app/favorites/loading.tsx`, `src/app/favorites/error.tsx`

**Interfaces:**
- Consumes: `getCurrentUser` (`@/lib/queries/apiAuth`), `getFavorites` (Task 2), `getMovieDetails`/`getTvShowDetails` (`@/lib/tmdb/{movies,series}`), `MediaCard`, `Container`, `Heading`, `ListSkeleton`, `paths`.
- Produces:
  ```tsx
  <FavoritesGrid favorites={Favorite[]} />   // server; resolves TMDB details in parallel, skips failures
  <FavoritesView />                          // server; redirects to /auth when signed out
  ```

- [ ] **Step 1: `FavoritesGrid.tsx`**

```tsx
import React from "react";
import MediaCard from "@/features/media/MediaCard";
import { getMovieDetails } from "@/lib/tmdb/movies";
import { getTvShowDetails } from "@/lib/tmdb/series";
import type { Favorite } from "@prisma/client";
import type { MediaSummary } from "@/lib/types";

async function FavoritesGrid({ favorites }: { favorites: Favorite[] }) {
  if (favorites.length === 0) {
    return <p className="text-white/60">No favorites yet.</p>;
  }

  const settled = await Promise.allSettled(
    favorites.map((favorite) =>
      favorite.mediaType === "movie"
        ? getMovieDetails(favorite.tmdbId)
        : getTvShowDetails(favorite.tmdbId),
    ),
  );

  const items: MediaSummary[] = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      items.push(result.value);
    } else {
      const favorite = favorites[index];
      console.warn(`favorite ${favorite.mediaType}:${favorite.tmdbId} unavailable`, result.reason);
    }
  });

  if (items.length === 0) {
    return <p className="text-white/60">No favorites yet.</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((media) => (
        <MediaCard media={media} key={`${media.mediaType}-${media.id}`} initialIsFavorite />
      ))}
    </div>
  );
}

export default FavoritesGrid;
```
(`initialIsFavorite` is always `true` here — every row in `favorites` is, by definition, a favorite. `MediaCard`'s new prop is added in Task 5; this file is written first and will fail to compile until Task 5 lands the prop, so run Task 4's verification only after Task 5's `MediaCard` change — see Task 5 Step 4, which explicitly re-runs `npm run build` covering both.)

- [ ] **Step 2: `FavoritesView.tsx`**

```tsx
import React from "react";
import { redirect } from "next/navigation";
import Container from "@/components/Container";
import Heading from "@/components/Heading";
import FavoritesGrid from "@/features/favorites/FavoritesGrid";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getFavorites } from "@/lib/actions/favorites";

async function FavoritesView() {
  const user = await getCurrentUser();
  if (!user) redirect(paths.auth());

  const favorites = await getFavorites();

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <Heading as="h2">My Favorites</Heading>
      <FavoritesGrid favorites={favorites} />
    </Container>
  );
}

export default FavoritesView;
```

- [ ] **Step 3: Route files**

`src/app/favorites/page.tsx`:
```tsx
import FavoritesView from "@/features/favorites/FavoritesView";

export const dynamic = "force-dynamic";

export default function FavoritesPage() {
  return <FavoritesView />;
}
```

`src/app/favorites/loading.tsx`:
```tsx
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <ListSkeleton itemsNumber={4} />
    </Container>
  );
}
```

`src/app/favorites/error.tsx`:
```tsx
"use client";
import { useEffect } from "react";
import Container from "@/components/Container";

export default function FavoritesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container className="flex flex-col items-center gap-4 pt-32 text-center">
      <p className="text-xl text-white">Could not load your favorites right now.</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90"
      >
        Try again
      </button>
    </Container>
  );
}
```

- [ ] **Step 4: Commit**

Verification for this task is deferred to Task 5 Step 4 (see the note in Step 1 — `MediaCard`'s `initialIsFavorite` prop does not exist until then). Commit now regardless; a broken intermediate build inside a single feature branch's history is acceptable since Task 5 fixes it in the very next commit and no task boundary here claims a green build.

```bash
git add src/features/favorites/FavoritesGrid.tsx src/features/favorites/FavoritesView.tsx "src/app/favorites/page.tsx" "src/app/favorites/loading.tsx" "src/app/favorites/error.tsx"
git commit -m "$(cat <<'EOF'
feat(favorites): FavoritesGrid, FavoritesView and the /favorites route

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 5: Heart button on detail pages and the optional `MediaCard` overlay

**Files:**
- Create: `src/features/favorites/DetailFavoriteButton.tsx`
- Modify: `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`, `src/features/media/MediaCard.tsx`, `src/features/media/MediaCard.test.tsx`, `src/features/media/MediaGrid.tsx`

**Interfaces:**
- Consumes: `FavoriteButton` (Task 3), `getFavoriteKeys` (Task 2).
- Produces:
  ```tsx
  <DetailFavoriteButton
    mediaType={"movie" | "tv"}
    tmdbId={number}
    title={string}
    posterPath={string | null}
    initialIsFavorite={boolean}
  />   // "use client"; absolutely positioned top-right
  ```
  `MediaCard` gains an optional `initialIsFavorite?: boolean` prop (renders nothing when `undefined`). `MediaGrid` gains an optional `favoriteKeys?: Set<string>` prop, threaded to each card as `favoriteKeys?.has(\`${media.mediaType}:${media.id}\`)`.

- [ ] **Step 1: `DetailFavoriteButton.tsx`**

```tsx
"use client";
import React from "react";
import FavoriteButton from "@/features/favorites/FavoriteButton";
import type { MediaType } from "@/lib/types";

interface DetailFavoriteButtonProps {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  initialIsFavorite: boolean;
}

function DetailFavoriteButton(props: DetailFavoriteButtonProps) {
  return (
    <div className="absolute right-4 top-4 z-20 md:right-8 md:top-8">
      <FavoriteButton {...props} size="md" />
    </div>
  );
}

export default DetailFavoriteButton;
```

- [ ] **Step 2: Wire it into `MovieDetailsView.tsx`**

Current imports and return, unchanged lines quoted:
```tsx
import { getMovieDetails, getMovieVideos, getSimilarMovies } from "@/lib/tmdb/movies";
import { getMovieCast } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";
```
Add two imports directly after them:
```tsx
import { getMovieDetails, getMovieVideos, getSimilarMovies } from "@/lib/tmdb/movies";
import { getMovieCast } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";
import DetailFavoriteButton from "@/features/favorites/DetailFavoriteButton";
import { getFavoriteKeys } from "@/lib/actions/favorites";
```

The component body currently reads:
```tsx
async function MovieDetailsView({ id }: { id: string }) {
  const movie = await getMovieDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  return (
    <div className="flex flex-col gap-8 ">
      <Billboard media={movie} className="h-[80dvh] " />

      <Container className="flex flex-col gap-4 lg:gap-12">
```
Replace with (only these lines change — everything from `<Container ...>` onward, and everything above `const movie = ...`, is untouched):
```tsx
async function MovieDetailsView({ id }: { id: string }) {
  const movie = await getMovieDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const favoriteKeys = new Set(
    await getFavoriteKeys().catch((e: unknown) => {
      console.warn(`favorite keys unavailable for movie ${id}`, e);
      return [];
    }),
  );

  return (
    <div className="flex flex-col gap-8 ">
      <div className="relative">
        <Billboard media={movie} className="h-[80dvh] " />
        <DetailFavoriteButton
          mediaType="movie"
          tmdbId={movie.id}
          title={movie.title}
          posterPath={movie.posterPath}
          initialIsFavorite={favoriteKeys.has(`movie:${movie.id}`)}
        />
      </div>

      <Container className="flex flex-col gap-4 lg:gap-12">
```
Note: by the time this branch is created, sub-projects 4 and 6 may have already inserted their own `Suspense` blocks or a `GenreChips` block as children of `Container` — this edit does not touch anything from `<Container ...>` onward, so those additions are preserved untouched regardless of their exact content at merge time.

- [ ] **Step 3: The same in `SeriesDetailsView.tsx`**

Current imports:
```tsx
import { getSimilarTvShows, getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";
import { getTvShowCast } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";
```
Add:
```tsx
import { getSimilarTvShows, getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";
import { getTvShowCast } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";
import DetailFavoriteButton from "@/features/favorites/DetailFavoriteButton";
import { getFavoriteKeys } from "@/lib/actions/favorites";
```

Current body:
```tsx
async function SeriesDetailsView({ id }: { id: string }) {
  const show = await getTvShowDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  return (
    <div className="flex flex-col gap-8 ">
      <Billboard media={show} className="h-[80dvh] " />

      <Container className="flex flex-col gap-4 lg:gap-12 ">
```
Replace with:
```tsx
async function SeriesDetailsView({ id }: { id: string }) {
  const show = await getTvShowDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const favoriteKeys = new Set(
    await getFavoriteKeys().catch((e: unknown) => {
      console.warn(`favorite keys unavailable for tv ${id}`, e);
      return [];
    }),
  );

  return (
    <div className="flex flex-col gap-8 ">
      <div className="relative">
        <Billboard media={show} className="h-[80dvh] " />
        <DetailFavoriteButton
          mediaType="tv"
          tmdbId={show.id}
          title={show.title}
          posterPath={show.posterPath}
          initialIsFavorite={favoriteKeys.has(`tv:${show.id}`)}
        />
      </div>

      <Container className="flex flex-col gap-4 lg:gap-12 ">
```
As in Step 2, nothing from `<Container ...>` onward is touched, including `<SeasonPicker .../>` and any additions from sub-projects 4/6.

- [ ] **Step 4: `MediaCard`'s optional overlay**

`MediaCard.tsx` currently:
```tsx
function MediaCard({ media }: { media: MediaSummary }) {
  const router = useRouter();
  const src = backdropUrl(media.backdropPath, "w500");

  return (
    <div onClick={() => router.push(mediaHref(media))}>
      <Card
        key={`${media.title}`}
        className=" group h-[300px]  cursor-pointer gap-0 overflow-hidden rounded-[14px] p-0 text-foreground shadow-nextui-md"
      >
        <div className="w-full h-full relative">
```
Add the import and prop, and a conditionally rendered overlay right after the `<Card ...>` opening tag:
```tsx
import FavoriteButton from "@/features/favorites/FavoriteButton";
```
```tsx
function MediaCard({ media, initialIsFavorite }: { media: MediaSummary; initialIsFavorite?: boolean }) {
  const router = useRouter();
  const src = backdropUrl(media.backdropPath, "w500");

  return (
    <div onClick={() => router.push(mediaHref(media))}>
      <Card
        key={`${media.title}`}
        className="group relative h-[300px] cursor-pointer gap-0 overflow-hidden rounded-[14px] p-0 text-foreground shadow-nextui-md"
      >
        {initialIsFavorite !== undefined && (
          <div className="absolute right-2 top-2 z-20" onClick={(e) => e.stopPropagation()}>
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
        <div className="w-full h-full relative">
```
(`onClick={(e) => e.stopPropagation()}` stops the card's own `router.push` handler from firing when the heart is clicked. Adding `relative` to `Card`'s className only establishes a positioning context — it changes no pixel on any page, since `initialIsFavorite` is `undefined` everywhere except the two call sites this plan adds.)

Add a test to `MediaCard.test.tsx`, appended after the existing `describe("MediaCard", ...)` block's last test:
```tsx
  it("renders no favorite overlay when initialIsFavorite is omitted", () => {
    render(<MediaCard media={base} />);
    expect(screen.queryByRole("button", { name: /favorites/ })).not.toBeInTheDocument();
  });

  it("renders the favorite overlay reflecting initialIsFavorite when provided", () => {
    render(<MediaCard media={base} initialIsFavorite />);
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toBeInTheDocument();
  });
```
This needs the `QueryClientProvider` wrapper `FavoriteButton` requires; add it to this test file's render helper — the file has no such wrapper today, so wrap only these two new assertions:
```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

function renderWithQuery(ui: React.ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}
```
and use `renderWithQuery` instead of `render` for every test in the file (the existing three tests do not use `FavoriteButton`, but wrapping them too keeps one render helper and is harmless — `QueryClientProvider` does not affect their assertions).

- [ ] **Step 5: `MediaGrid`'s optional `favoriteKeys`**

`MediaGrid.tsx` currently:
```tsx
interface MediaGridProps {
  title: string;
  href?: string;
  fetchItems: () => Promise<Paginated<MediaSummary>>;
  displayCount?: number;
  showPagination?: boolean;
}

async function MediaGrid({
  title, href, fetchItems, displayCount = 4, showPagination = false,
}: MediaGridProps) {
  const { items, totalPages } = await fetchItems();
```
and later:
```tsx
      <div className="grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 ">
        {items.slice(0, displayCount).map((media, index) => (
          <MediaCard media={media} key={`${media.title}-${index}`} />
        ))}
      </div>
```
Replace with:
```tsx
interface MediaGridProps {
  title: string;
  href?: string;
  fetchItems: () => Promise<Paginated<MediaSummary>>;
  displayCount?: number;
  showPagination?: boolean;
  favoriteKeys?: Set<string>;
}

async function MediaGrid({
  title, href, fetchItems, displayCount = 4, showPagination = false, favoriteKeys,
}: MediaGridProps) {
  const { items, totalPages } = await fetchItems();
```
```tsx
      <div className="grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 ">
        {items.slice(0, displayCount).map((media, index) => (
          <MediaCard
            media={media}
            key={`${media.title}-${index}`}
            initialIsFavorite={favoriteKeys?.has(`${media.mediaType}:${media.id}`)}
          />
        ))}
      </div>
```
No existing caller of `<MediaGrid .../>` passes `favoriteKeys`, so `initialIsFavorite` stays `undefined` and every existing page is pixel-identical.

- [ ] **Step 6: Run tests, lint, tsc, build; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit && npm run build`
Expected: build succeeds, route table unchanged in count (favorites route was already added in Task 4; this task changes existing routes only).

```bash
git add src/features/favorites/DetailFavoriteButton.tsx src/features/movies/MovieDetailsView.tsx src/features/series/SeriesDetailsView.tsx src/features/media/MediaCard.tsx src/features/media/MediaCard.test.tsx src/features/media/MediaGrid.tsx
git commit -m "$(cat <<'EOF'
feat(favorites): heart button on detail pages, optional MediaCard overlay

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 6: Navbar entry, and visual harness

**Files:**
- Modify: `src/components/NavbarAuthAvatar.tsx`, `scripts/visual/shoot.mjs`, `scripts/visual/behavior.mjs`, `scripts/visual/README.md`, `scripts/visual/baseline/*`

**Interfaces:**
- Produces: a "Favorites" item in the avatar dropdown linking to `paths.favorites()`.

- [ ] **Step 1: Add the dropdown item**

`NavbarAuthAvatar.tsx` currently imports:
```tsx
import { Avatar, Dropdown, Link, Spinner } from "@heroui/react";
import { paths } from "@/app/paths";
import { signOut } from "next-auth/react";
import DropdownBackdrop from "@/components/DropdownBackdrop";
```
Add `useRouter`:
```tsx
import { Avatar, Dropdown, Link, Spinner } from "@heroui/react";
import { paths } from "@/app/paths";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import DropdownBackdrop from "@/components/DropdownBackdrop";
```
The component currently reads:
```tsx
function NavbarAuthAvatar() {
  const { user, isLoading } = useCurrentUser();
  const [isOpen, setIsOpen] = React.useState(false);
```
Add a router:
```tsx
function NavbarAuthAvatar() {
  const { user, isLoading } = useCurrentUser();
  const [isOpen, setIsOpen] = React.useState(false);
  const router = useRouter();
```
The menu currently reads:
```tsx
        <Dropdown.Menu
          aria-label="Profile Actions"
          className="gap-0.5 p-1"
          onAction={(key) => {
            if (key !== "logout") return;
            void signOut({
              callbackUrl: paths.home(),
            });
          }}
        >
          <Dropdown.Item
            className="h-14 gap-2 rounded-[8px] px-2 py-1.5"
            id="profile"
            textValue={`Signed in as ${user?.email}`}
          >
            <div className="flex flex-col">
              <p className="font-semibold">Signed in as</p>
              <p className="font-semibold">{user?.email}</p>
            </div>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="logout"
            textValue="Log Out"
            variant="danger"
          >
            <span>Log Out</span>
          </Dropdown.Item>
        </Dropdown.Menu>
```
Replace with:
```tsx
        <Dropdown.Menu
          aria-label="Profile Actions"
          className="gap-0.5 p-1"
          onAction={(key) => {
            if (key === "logout") {
              void signOut({ callbackUrl: paths.home() });
              return;
            }
            if (key === "favorites") {
              router.push(paths.favorites());
            }
          }}
        >
          <Dropdown.Item
            className="h-14 gap-2 rounded-[8px] px-2 py-1.5"
            id="profile"
            textValue={`Signed in as ${user?.email}`}
          >
            <div className="flex flex-col">
              <p className="font-semibold">Signed in as</p>
              <p className="font-semibold">{user?.email}</p>
            </div>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="favorites"
            textValue="Favorites"
          >
            <span>Favorites</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="logout"
            textValue="Log Out"
            variant="danger"
          >
            <span>Log Out</span>
          </Dropdown.Item>
        </Dropdown.Menu>
```

- [ ] **Step 2: Add the signed-out favorites page to `shoot.mjs`**

Find `STATIC_PAGES` (today: `home`, `movies-popular`, `movies-top_rated`, `series-popular`, `auth`, `profiles`) and add one entry:
```js
{ slug: 'favorites-signed-out', path: '/favorites' },
```
The harness has no authenticated session, so `/favorites` always redirects server-side to `/auth`; `capturePage` records `entry.finalUrl` after the redirect, which is the evidence the redirect happened (the screenshot itself will look like the `auth` page).

- [ ] **Step 3: Add two behavior checks**

Read `scripts/visual/behavior.mjs` and confirm the current last check number (expected `12` on `main`, `18` after sub-projects 4/5/6 merge — each of enrichment, search and genre browse appends 2). Append, after the last existing `await test(...)` block and before `await browser.close();`, using `N` for whatever that number turns out to be (expected `19` and `20`):
```js
await test(`${N + 1}. favorite heart while signed out opens the auth modal without navigating`, D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const heart = page.getByRole('button', { name: 'Add to favorites' }).first();
  const urlBefore = page.url();
  await heart.click();
  await page.waitForTimeout(600);
  const dialogCount = await page.locator('[role="dialog"]').count();
  if (!dialogCount) throw new Error('auth modal did not open');
  if (page.url() !== urlBefore) throw new Error(`navigated away to ${page.url()}`);
  return `modal opened (role=dialog x${dialogCount}), stayed on ${page.url()}`;
});

await test(`${N + 2}. favorite heart starts unpressed with the correct aria-label`, D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const hearts = page.locator('button[aria-label="Add to favorites"]');
  const count = await hearts.count();
  if (count < 1) throw new Error('no favorite button found');
  const pressed = await hearts.first().getAttribute('aria-pressed');
  if (pressed !== 'false') throw new Error(`aria-pressed was "${pressed}", expected "false"`);
  return `${count} favorite button(s), aria-pressed="false", aria-label="Add to favorites"`;
});
```
Replace the literal `${N + 1}`/`${N + 2}` template expressions with the actual numbers once `N` is known (e.g. `'19. ...'`, `'20. ...'`) to match the file's existing numbering style, which hardcodes the number in each test's name string. If the file's `test()` helper signature differs from `test(name, viewport, fn)` shown here, adapt to the actual signature without changing the assertions.

- [ ] **Step 4: Run the harness against the build**

```bash
npm run build
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3100
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
npm run visual:behavior -- http://localhost:3100
kill $(lsof -ti:3100)
cat scripts/visual/out/report/report.md
ls scripts/visual/baseline/movies-634649-* 2>/dev/null && echo "movies-634649 present"
```
Expected: `movies-969681-*` and `series-51025-*` FAIL (new heart button over the billboard's top-right corner); `movies-634649-*` FAILs too if it exists in the baseline (added by sub-project 4's collection work); `favorites-signed-out-*` reported as missing in baseline (new page); every other slug PASSes. Read `scripts/visual/README.md`'s "Live data drift" section before treating any `home`/`*-popular`/`*-similar` diff as anything other than expected drift. Behavior: all checks pass, including the two new ones.

- [ ] **Step 5: Inspect and re-baseline**

Open the diff PNGs for `movies-969681`, `series-51025`, and `movies-634649` (if present) with the Read tool: the only new region on each must be the heart button in the billboard's top-right corner, nothing else shifted (this plan adds no new section to the page, only an overlay). Then:
```bash
cp scripts/visual/out/candidate/movies-969681-*.png scripts/visual/out/candidate/series-51025-*.png scripts/visual/out/candidate/favorites-signed-out-*.png scripts/visual/baseline/
ls scripts/visual/baseline/movies-634649-*.png 2>/dev/null && cp scripts/visual/out/candidate/movies-634649-*.png scripts/visual/baseline/
node -e '
const fs=require("fs");
const b=JSON.parse(fs.readFileSync("scripts/visual/baseline/manifest.json"));
const c=JSON.parse(fs.readFileSync("scripts/visual/out/candidate/manifest.json"));
const take=new Set(["movies-969681","series-51025","favorites-signed-out","movies-634649"]);
b.pages=b.pages.filter(p=>!take.has(p.slug)).concat(c.pages.filter(p=>take.has(p.slug)));
fs.writeFileSync("scripts/visual/baseline/manifest.json",JSON.stringify(b,null,2));
'
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
```
Expected: every slug PASSes, "Manifest differences: None".

- [ ] **Step 6: README and commit**

Add to `scripts/visual/README.md`'s page list a note for `/favorites` (signed-out redirect to `/auth`), and append to the re-baseline history section:
```
2026-09-12 — Favorites heart button: movies-969681 and series-51025 (and movies-634649, if present) re-baselined for the new FavoriteButton overlay in the billboard's top-right corner. favorites-signed-out added as a new baseline (redirects to /auth with no session in the harness).
```

```bash
git add src/components/NavbarAuthAvatar.tsx scripts/visual/shoot.mjs scripts/visual/behavior.mjs scripts/visual/README.md scripts/visual/baseline
git commit -m "$(cat <<'EOF'
test(visual): favorites nav entry, signed-out redirect page, heart behavior checks

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

### Task 7: Docs

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Edit**

Routes list currently reads:
```
- `src/app/` routes: `/`, `/movies?list=`, `/movies/[id]`, `/series?list=`, `/series/[id]`, `/series/[id]/season/[seasonNumber]`, `/series/[id]/season/[seasonNumber]/episode/[episodeNumber]`, `/people/[id]`, `/auth`, `/profiles`, `/api/auth/[...nextauth]`.
```
Append `/favorites` before `/auth`:
```
- `src/app/` routes: `/`, `/movies?list=`, `/movies/[id]`, `/series?list=`, `/series/[id]`, `/series/[id]/season/[seasonNumber]`, `/series/[id]/season/[seasonNumber]/episode/[episodeNumber]`, `/people/[id]`, `/favorites`, `/auth`, `/profiles`, `/api/auth/[...nextauth]`.
```

Layout line currently reads:
```
- `src/features/{auth,common,media,movies,people,series,profiles}` feature modules; `src/components/` shared UI; `src/lib/{tmdb,types,queries,auth,actions,db}`.
```
Add `favorites`:
```
- `src/features/{auth,common,favorites,media,movies,people,series,profiles}` feature modules; `src/components/` shared UI; `src/lib/{tmdb,types,queries,auth,actions,db}`.
```

Data flow section currently ends with:
```
- Home page is `force-dynamic`.
```
Insert one sentence before it:
```
- `/favorites` requires a session: `FavoritesView` calls `getCurrentUser()` (`src/lib/queries/apiAuth.ts`) and redirects to `/auth` when signed out; `src/lib/actions/favorites.ts` (`toggleFavorite`, `getFavorites`, `getFavoriteKeys`) reads the NextAuth session server-side on every call and treats a missing session as `{ error: "unauthenticated" }` for the mutation or an empty result for the reads, rather than throwing. `/favorites` is `force-dynamic` (personalized per request).
- Home page is `force-dynamic`.
```

No change needed to "Known quirks" (neither quirk listed there is touched by this work) or to the Prisma commands block (`npx prisma db push` / `npx prisma studio` already documented and now also apply to `Favorite`).

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "$(cat <<'EOF'
docs: favorites route, feature folder, and the session-gated data-flow note

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
)"
```

---

## Merge notes

- This is the last sub-project; it branches from `main` only after sub-projects 4, 5 and 6 have each merged in order, so there is no parallel-merge coordination left to do — this plan is written and executed sequentially against the fully-merged `main`.
- Files this plan shares with earlier sub-projects, and exactly what changes here:
  - `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx` (touched by sub-projects 4 and 6): this plan only wraps the existing `<Billboard .../>` line in a new `relative` sibling `<div>` and adds two imports plus one `favoriteKeys` computation before `return`. Nothing from `<Container ...>` onward is touched, so whatever `Suspense`/`GenreChips` blocks 4 and 6 already inserted there survive untouched.
  - `CLAUDE.md`: additive lines only (routes, feature-folder list, one data-flow sentence), consistent with every other sub-project's rule for this file.
  - `scripts/visual/{shoot.mjs,behavior.mjs,README.md,baseline/*}`: additive (`favorites-signed-out` page, two behavior checks numbered relative to whatever `N` sub-projects 4/5/6 left behind), plus a re-baseline of the two (or three, if `movies-634649` exists) detail-page slugs for the heart overlay only.
  - `src/components/NavbarAuthAvatar.tsx`: not touched by any other sub-project; this plan is its sole editor.
  - `src/features/media/MediaCard.tsx`, `MediaGrid.tsx`: not touched by any other sub-project; both new props are optional and default to rendering nothing extra, so no other sub-project's use of these components changes behavior.
  - `src/features/auth/AuthModal.tsx`: an unused stub (`<div></div>`) with no other consumer anywhere in the codebase; this plan is free to replace its entire contents.
- No other sub-project creates or reads `prisma/schema.prisma`, `src/lib/actions/*`, or anything under `src/features/favorites/`, so Tasks 1–4 carry no merge risk at all.

## Self-review

- Spec coverage: `Favorite` model exactly as specified, `User.favoriteIds` and `Movie` dropped after an emptiness check ✔ T1; `toggleFavorite`/`getFavorites` (plus `getFavoriteKeys`, needed for the card-overlay binding spec 5.3 describes but doesn't name) ✔ T2; `FavoriteButton` client component with `initialIsFavorite` from the server, optimistic React Query mutation keyed `["favorites"]`, opens `AuthModal` on `unauthenticated` ✔ T3; `MediaCard` optional compact overlay, list pages *able* to pass `isFavorite` per card via the new `favoriteKeys` prop on `MediaGrid` ✔ T5 (spec 5.3's "list pages fetch the user's favorite ids once and pass `isFavorite` per card" describes the mechanism this plan builds; wiring it into the home/`?list=` pages themselves is not requested by the Task instructions this plan was scoped against, and doing so would make those pages personalized/dynamic — a change beyond "Favorites" itself — so only `/favorites` and the two detail pages call it); `/favorites` dynamic route with session gate and empty state ✔ T4; DB read then parallel TMDB detail fetch via `Promise.allSettled`, skipping failures ✔ T4; heart button on both detail pages ✔ T5; "Favorites" nav entry ✔ T6; unit tests for actions (Prisma + `getServerSession` mocked) ✔ T2; component test for optimistic toggle and rollback ✔ T3; harness page + 2 signed-out behavior checks + re-baseline ✔ T6; docs ✔ T7.
- Placeholders: none. No `TBD`, `TODO`, or "similar to" anywhere in this plan's code.
- Type consistency: `ToggleFavoriteInput`/`ToggleFavoriteResult` (favorites.ts) consumed by `FavoriteButton`; `Favorite` (`@prisma/client`) consumed by `FavoritesGrid`, `getFavorites`; `MediaType` (`@/lib/types`) used by `FavoriteButton`, `DetailFavoriteButton`; `paths.favorites()` (already exists, unchanged) used by `FavoritesView`'s redirect target is `paths.auth()` and by `NavbarAuthAvatar`'s new item; `MediaSummary` returned by `getMovieDetails`/`getTvShowDetails` is structurally what `MediaCard` and `Billboard` already accept (both already receive `MovieDetails`/`TvShowDetails` directly today), so `FavoritesGrid` needs no mapping step.
- Destructive-step gate: Task 1 Step 2's Node script is the only thing standing between `db push` and running; it is a read-only query (`findMany`) against `favoriteIds`, non-zero exit on any non-empty result, and the step's own text says to stop rather than proceed.
- Spec gap: none found that couldn't be resolved from the spec, the shared brief, or reading the live source.
