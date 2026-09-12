# Genre Browse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a visitor browse movies or series by genre. Both detail pages grow a row of genre chips linking to `/movies/genre/[id]` and `/series/genre/[id]`, each a paginated grid of everything TMDB returns for that genre, sorted by popularity.

**Architecture:** `lib/tmdb/discover.ts` calls `/discover/movie` and `/discover/tv` with `with_genres`, `sort_by=popularity.desc`, `include_adult=false`, and reuses the existing `mapMovieSummary`/`mapTvShowSummary` mappers and genre maps from `movies.ts`/`series.ts`/`genres.ts` to produce `Paginated<MovieSummary>` / `Paginated<TvShowSummary>` — no new domain types are needed since those shapes already exist. `lib/tmdb/genres.ts` gains a small additive block exposing the genre catalogue in list form (`getMovieGenres`/`getTvGenres`) plus a pure `genreIdByName` lookup, because `MovieDetails.genres`/`TvShowDetails.genres` store genre *names*, not ids, so a chip has to re-resolve a name back to an id before it can link anywhere. `features/common/GenreChips.tsx` is a small async server component doing exactly that resolution (its id-lookup logic is factored into an exported pure function, `resolveGenreChips`, so it is unit-tested without a fetch); it is inserted as the first child of `Container` on both detail views. `features/media/GenreGridView.tsx` composes a raw `<h1>` genre heading with the existing `MediaGrid` component, reusing the exact `displayCount={21}` / `showPagination` shape already used by `/movies?list=` and `/series?list=`. Two new leaf routes, `app/movies/genre/[id]` and `app/series/genre/[id]`, each get `page.tsx`, `loading.tsx`, `error.tsx`.

**Tech Stack:** Next 16 App Router, React 19, TypeScript 5.9, Tailwind 4, Vitest + RTL, Playwright harness in `scripts/visual/`. No HeroUI component is introduced: chips are plain `next/link`/`span` pills styled like the genre `<span>`s already used in `MediaCard`/`Billboard`, not a HeroUI `Chip`, so no `mcp__heroui-react__get_component_docs` lookup is needed for this plan.

**Spec:** `docs/superpowers/specs/2026-09-11-media-domains-design.md` — section 2 row 6 (Genre browse), section 3.2 (`lib/tmdb/discover.ts`, `features/common/GenreChips`), section 4 rows `/movies/genre/[id]?page=`, `/series/genre/[id]?page=` and the "Genre chips on detail pages link to the genre routes" note, section 7 (tests).

**Shared brief:** `scratchpad/planning/shared-brief.md` (sub-projects 3–6). This is sub-project 6, depends on 1 (merged) and 4 (parallel; not depended on for compilation — see Merge notes), runs in parallel with 4 and 5, merges last (order 4 → 5 → 6).

## Global Constraints

- Branch off `main` (`ed58789` or later): `git checkout -b feat/genre-browse main`. Never commit to `main`. Never run `git reset`, `git rebase`, `git commit --amend`, or any other history rewrite on this branch.
- Env var names stay exactly `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY`. The `TMBD` misspelling is deliberate; do not "fix" it.
- `MediaType` is `"movie" | "tv"`. Every internal href comes from `src/app/paths.ts`. `paths.movieGenre(id, page?)` and `paths.seriesGenre(id, page?)` **already exist and are already unit-tested** in `src/app/paths.test.ts` — do not add or rename them.
- Nothing outside `src/lib/tmdb` imports `src/lib/tmdb/types.raw.ts`. This plan does not touch `types.raw.ts` at all: `/discover/movie` and `/discover/tv` return the same item shape as `/movie/popular` and `/tv/popular` (`RawMovieSummary`/`RawTvSummary`, already declared), and the genre catalogue is `RawGenreList`, already declared and already used by `getMovieGenreMap`/`getTvGenreMap`.
- No new `lib/types/*.ts` file is needed either: `discoverMovies`/`discoverTvShows` return `Paginated<MovieSummary>`/`Paginated<TvShowSummary>` (existing types), and the genre catalogue is `Genre[]` (existing type in `lib/types/common.ts`). This is a deliberate deviation from the shared brief's "`lib/types/discover.ts` if needed" — it is not needed; recorded in Self-review.
- Component naming: `*Hero` top banner, `*View` page-level composition, `*Row` horizontal scroller, `*List` vertical list, `*Grid` paginated grid, `*Card` a single item, `*Chips` a resolved set of pill links. `GenreGridView` combines a page-level composition with a grid, per the exact name given in the shared brief.
- Required vs optional data (spec section 4): for `/movies/genre/[id]` and `/series/genre/[id]`, the genre catalogue (to resolve the id to a display name and to validate it exists) is **required** — a TMDB 404 or an id absent from the catalogue maps to `notFound()`, any other error propagates to the route's `error.tsx`. The discover fetch itself (the grid's page of results) is wrapped in `MediaGrid`'s own `<Suspense>`, matching `/movies?list=`/`/series?list=` exactly; `MediaGrid` does not catch its own fetch errors, so a discover failure also reaches `error.tsx`. `GenreChips` treats the genre catalogue as **optional**: if it fails to load, it logs `console.warn` and renders the given names as plain, unlinked chips rather than disappearing entirely, because the names themselves are already part of the (already-fetched, required) movie/show details and are still useful without a link.
- **`src/components/Heading.tsx` only implements `as="h2"`.** `as="h1"`, `"h3"`–`"h6"` render an *empty element and silently drop their children*. The genre page's title MUST use a raw `<h1>`, exactly as `PersonHero.tsx` and `SeasonView.tsx` do. Never write `<Heading as="h1">`. `MediaGrid` still renders its own `<Heading as="h2">{title}</Heading>` for its mandatory `title` prop; on the genre page this necessarily repeats the `<h1>`'s text once, since the grid is the page's only section and `MediaGrid` (a file this plan does not own — see Merge notes) cannot be given an optional/hidden title. This is intentional and cheap; see Self-review.
- Existing pages stay pixel-identical except the one intentional change: both detail pages gain a row of genre chips as the very first thing inside `Container`, above what is currently there. Re-baseline `movies-969681-*` and `series-51025-*` for that change only, in Task 5, after inspecting the diff PNGs. `movies-genre-28` and `series-genre-18` are brand-new baseline pages, not re-baselines.
- Fixed ids for this plan (per the shared brief): movie genre `28` (Action), tv genre `18` (Drama). Harness slugs: `movies-genre-28` (`/movies/genre/28`), `series-genre-18` (`/series/genre/18`).
- Commit after every task with the message given; trailer on every commit:
  ```
  Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Tasks 3, 4, 5 also `npm run build`. Note `npm test` alone starts Vitest in watch mode — always pass `-- --run`. There is no `typecheck` script; use `npx tsc --noEmit`.
- Stage explicit paths only; verify with `git show --stat HEAD`.
- Project path contains a space: always quote `"/Users/moshehaby/Projects/Next JS/watch-wave"`.
- **Parallel execution.** Sub-projects 4 (detail enrichment), 5 (search) and 6 (this plan) run in separate worktrees off the same `main` and merge in order 4 → 5 → 6. This plan puts all new logic in new files and touches exactly four existing files with small, additive, separately-committed edits: `src/lib/tmdb/genres.ts` (Task 2, appended block only), `src/features/movies/MovieDetailsView.tsx` and `src/features/series/SeriesDetailsView.tsx` (Task 3, one new line each, no existing line changed), and `scripts/visual/shoot.mjs`/`behavior.mjs`/`README.md`/`baseline/*` and `CLAUDE.md` (Tasks 5–6, additive only). See Merge notes for the exact insertion points sub-project 4 will land next to.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `src/lib/tmdb/discover.ts`, `discover.test.ts` | `discoverMovies`, `discoverTvShows` | 1 |
| `src/lib/tmdb/__fixtures__/discover-movie-28.json`, `discover-tv-18.json` | recorded `/discover/movie`, `/discover/tv` responses | 1 |
| `src/lib/tmdb/genres.ts`, `genres.test.ts` | + `getMovieGenres`, `getTvGenres`, `genreIdByName` | 2 |
| `src/features/common/GenreChips.tsx`, `GenreChips.test.tsx` | resolves genre names to ids, renders chip links | 3 |
| `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx` | + GenreChips, first child of `Container` | 3 |
| `src/features/media/GenreGridView.tsx` | genre heading + paginated grid | 4 |
| `src/app/movies/genre/[id]/page.tsx`, `loading.tsx`, `error.tsx` | movie genre route | 4 |
| `src/app/series/genre/[id]/page.tsx`, `loading.tsx`, `error.tsx` | series genre route | 4 |
| `scripts/visual/shoot.mjs`, `behavior.mjs`, `README.md`, `baseline/*` | + 2 pages, 2 behavior checks, re-baseline the chips row | 5 |
| `CLAUDE.md` | routes + genre resolution note | 6 |

---

### Task 1: `lib/tmdb/discover.ts`

**Files:**
- Create: `src/lib/tmdb/discover.ts`, `src/lib/tmdb/discover.test.ts`, `src/lib/tmdb/__fixtures__/discover-movie-28.json`, `src/lib/tmdb/__fixtures__/discover-tv-18.json`

**Interfaces:**
- Consumes: `tmdbFetch` (`@/lib/tmdb/client`), `getMovieGenreMap`/`getTvGenreMap`/`GenreMap` (`@/lib/tmdb/genres`), `mapMovieSummary` (`@/lib/tmdb/movies`), `mapTvShowSummary` (`@/lib/tmdb/series`), `RawMovieSummary`/`RawTvSummary`/`RawPaginated` (`./types.raw`).
- Produces:
  ```ts
  // @/lib/tmdb/discover
  export async function discoverMovies(params: { genreId: number; page?: number }): Promise<Paginated<MovieSummary>>
  export async function discoverTvShows(params: { genreId: number; page?: number }): Promise<Paginated<TvShowSummary>>
  ```

**Why no new raw or domain types:** `/discover/movie` and `/discover/tv` return the exact same paginated item shape as `/movie/popular` and `/tv/popular` (id, title/name, overview, poster/backdrop paths, release/first-air date, vote_average, genre_ids) — already `RawMovieSummary`/`RawTvSummary`. Reusing `mapMovieSummary`/`mapTvShowSummary` avoids a second, drifting copy of that mapping.

- [ ] **Step 1: Record fixtures**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/discover/movie?api_key=$TMDB_API_KEY&language=en-US&with_genres=28&page=1&sort_by=popularity.desc&include_adult=false" > $F/discover-movie-28.json
curl -s "$TMBD_BASE_URL/discover/tv?api_key=$TMDB_API_KEY&language=en-US&with_genres=18&page=1&sort_by=popularity.desc&include_adult=false" > $F/discover-tv-18.json
grep -l "$TMDB_API_KEY" $F/discover-movie-28.json $F/discover-tv-18.json && echo LEAK || echo "fixtures clean"
node -e '
const m=require("./src/lib/tmdb/__fixtures__/discover-movie-28.json");
const t=require("./src/lib/tmdb/__fixtures__/discover-tv-18.json");
console.log("movie results:", m.results.length, "| tv results:", t.results.length);'
```
Expected: `fixtures clean` and both result counts greater than 0 (TMDB's Action and Drama catalogues are large; an empty page here would mean the query params were wrong).

- [ ] **Step 2: Write the failing test**

`src/lib/tmdb/discover.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import discoverMovie28 from "./__fixtures__/discover-movie-28.json";
import discoverTv18 from "./__fixtures__/discover-tv-18.json";
import genresMovie from "./__fixtures__/genres-movie.json";
import genresTv from "./__fixtures__/genres-tv.json";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "@/lib/tmdb/types.raw";

const rawMovies = discoverMovie28 as RawPaginated<RawMovieSummary>;
const rawTv = discoverTv18 as RawPaginated<RawTvSummary>;

afterEach(() => vi.unstubAllGlobals());

function stubSequence(bodies: unknown[]) {
  const fn = vi.fn();
  for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("discoverMovies", () => {
  it("fetches /discover/movie with the genre, sort and adult filters and maps a Paginated<MovieSummary>", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    const page = await discoverMovies({ genreId: 28 });
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/discover/movie") && u.includes("with_genres=28"))).toBe(true);
    expect(calls.some((u) => u.includes("sort_by=popularity.desc"))).toBe(true);
    expect(calls.some((u) => u.includes("include_adult=false"))).toBe(true);
    expect(calls.some((u) => u.includes("page=1"))).toBe(true);
    expect(page.items).toHaveLength(rawMovies.results.length);
    expect(page.items[0].mediaType).toBe("movie");
    expect(page.totalPages).toBe(rawMovies.total_pages);
    expect(page.totalResults).toBe(rawMovies.total_results);
  });

  it("forwards an explicit page number", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    await discoverMovies({ genreId: 28, page: 3 });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("page=3"))).toBe(true);
  });
});

describe("discoverTvShows", () => {
  it("fetches /discover/tv with the genre, sort and adult filters and maps a Paginated<TvShowSummary>", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    const page = await discoverTvShows({ genreId: 18 });
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/discover/tv") && u.includes("with_genres=18"))).toBe(true);
    expect(page.items).toHaveLength(rawTv.results.length);
    expect(page.items[0].mediaType).toBe("tv");
    expect(page.totalPages).toBe(rawTv.total_pages);
  });
});
```
`.some()` (not a fixed call index) is used deliberately, matching `movies.test.ts`'s own `getMovies` test: `getMovieGenreMap`/`getTvGenreMap` are wrapped in React's `cache()`, so a second call to `discoverMovies`/`discoverTvShows` in the same test file may resolve the genre map from the first call's cache without hitting the stubbed `fetch` again. Neither test here depends on the genre-list call happening a specific number of times, only on the discover URL's shape, so this is safe regardless of that caching.

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/discover.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 4: Implement `discover.ts`**

```ts
import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap, type GenreMap } from "./genres";
import { mapMovieSummary } from "./movies";
import { mapTvShowSummary } from "./series";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "./types.raw";
import type { MovieSummary, Paginated, TvShowSummary } from "@/lib/types";

/** TMDB /discover defaults for genre browse: highest popularity first, no adult titles. */
const DISCOVER_PARAMS = { sort_by: "popularity.desc", include_adult: "false" } as const;

function toMoviePage(raw: RawPaginated<RawMovieSummary>, genres: GenreMap): Paginated<MovieSummary> {
  return {
    items: raw.results.map((r) => mapMovieSummary(r, genres)),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

function toTvPage(raw: RawPaginated<RawTvSummary>, genres: GenreMap): Paginated<TvShowSummary> {
  return {
    items: raw.results.map((r) => mapTvShowSummary(r, genres)),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

export async function discoverMovies({
  genreId,
  page = 1,
}: {
  genreId: number;
  page?: number;
}): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>("/discover/movie", {
      ...DISCOVER_PARAMS,
      with_genres: genreId,
      page,
    }),
  ]);
  return toMoviePage(raw, genres);
}

export async function discoverTvShows({
  genreId,
  page = 1,
}: {
  genreId: number;
  page?: number;
}): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>("/discover/tv", {
      ...DISCOVER_PARAMS,
      with_genres: genreId,
      page,
    }),
  ]);
  return toTvPage(raw, genres);
}
```

- [ ] **Step 5: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/lib/tmdb/discover.ts src/lib/tmdb/discover.test.ts src/lib/tmdb/__fixtures__/discover-movie-28.json src/lib/tmdb/__fixtures__/discover-tv-18.json
git commit -m "feat(tmdb): discover movies and tv shows by genre"
```

---

### Task 2: `lib/tmdb/genres.ts` additive block

**Files:**
- Modify: `src/lib/tmdb/genres.ts`, `src/lib/tmdb/genres.test.ts`

**Interfaces:**
- Consumes: `tmdbFetch` (`./client`), `RawGenreList` (`./types.raw`), `Genre` (`@/lib/types`).
- Produces:
  ```ts
  // @/lib/tmdb/genres (additive)
  export const getMovieGenres: () => Promise<Genre[]>
  export const getTvGenres: () => Promise<Genre[]>
  export function genreIdByName(name: string, genres: Genre[]): number | undefined
  ```

`RawGenre` (`{ id: number; name: string }`) and `Genre` (`{ id: number; name: string }`) already have identical shapes, so `getMovieGenres`/`getTvGenres` return the fetched list directly, typed as `Genre[]`, with no per-item mapper. Both are wrapped in React's `cache()` like the existing `getMovieGenreMap`/`getTvGenreMap`, for the same reason documented at the top of the file: `cache()` dedupes within a request, and `tmdbFetch`'s 24h `revalidate` data cache dedupes the identical `/genre/movie/list`/`/genre/tv/list` URL across the two different wrapper functions (the "list" getters here and the existing "map" getters), so adding this block does not double the number of real TMDB round trips.

- [ ] **Step 1: Write the failing tests** (append to `src/lib/tmdb/genres.test.ts`; extend the existing import line rather than duplicating it)

Change:
```ts
import { getMovieGenreMap, getTvGenreMap } from "@/lib/tmdb/genres";
```
to:
```ts
import { genreIdByName, getMovieGenreMap, getMovieGenres, getTvGenreMap, getTvGenres } from "@/lib/tmdb/genres";
```

Append:
```ts
describe("genre lists", () => {
  it("getMovieGenres returns the movie genre catalogue in id/name form", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ genres: [{ id: 28, name: "Action" }, { id: 12, name: "Adventure" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await getMovieGenres()).toEqual([{ id: 28, name: "Action" }, { id: 12, name: "Adventure" }]);
    expect(fetchMock.mock.calls[0][0]).toContain("/genre/movie/list");
  });

  it("getTvGenres uses the tv endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ genres: [{ id: 18, name: "Drama" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await getTvGenres()).toEqual([{ id: 18, name: "Drama" }]);
    expect(fetchMock.mock.calls[0][0]).toContain("/genre/tv/list");
  });
});

describe("genreIdByName", () => {
  const genres = [{ id: 28, name: "Action" }, { id: 18, name: "Drama" }];

  it("resolves a case-insensitive match", () => {
    expect(genreIdByName("action", genres)).toBe(28);
    expect(genreIdByName("Drama", genres)).toBe(18);
  });

  it("returns undefined for a name not in the list", () => {
    expect(genreIdByName("Not A Genre", genres)).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/genres.test.ts`
Expected: FAIL, `getMovieGenres`/`getTvGenres`/`genreIdByName` are not exported.

- [ ] **Step 3: Implement** (append to `src/lib/tmdb/genres.ts`, and add the one new import)

Change the top import line:
```ts
import { cache } from "react";
import { tmdbFetch } from "./client";
import type { RawGenreList } from "./types.raw";
```
to:
```ts
import { cache } from "react";
import { tmdbFetch } from "./client";
import type { RawGenreList } from "./types.raw";
import type { Genre } from "@/lib/types";
```

Append at the end of the file:
```ts

// --- genre browse ---

/**
 * List form of the genre catalogue (id + name), for genre-browse pages and
 * chip links. `RawGenre` and `Genre` already share the same `{ id, name }`
 * shape, so the fetched list is returned as-is, just typed as the domain
 * type instead of the raw one.
 */
export const getMovieGenres = cache(
  async (): Promise<Genre[]> => (await tmdbFetch<RawGenreList>("/genre/movie/list")).genres,
);

export const getTvGenres = cache(
  async (): Promise<Genre[]> => (await tmdbFetch<RawGenreList>("/genre/tv/list")).genres,
);

/**
 * Case-insensitive lookup of a genre id by its display name. Needed because
 * `MediaSummary.genres` (on `MovieDetails`/`TvShowDetails`) stores resolved
 * genre *names*, not ids, so a genre chip has to resolve back to an id
 * before it can link anywhere.
 */
export function genreIdByName(name: string, genres: Genre[]): number | undefined {
  return genres.find((g) => g.name.toLowerCase() === name.toLowerCase())?.id;
}
```

- [ ] **Step 4: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/lib/tmdb/genres.ts src/lib/tmdb/genres.test.ts
git commit -m "feat(tmdb): genre list lookups and name-to-id resolution for genre browse"
```

---

### Task 3: `GenreChips` and the chip row on both detail pages

**Files:**
- Create: `src/features/common/GenreChips.tsx`, `src/features/common/GenreChips.test.tsx`
- Modify: `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`

**Interfaces:**
- Consumes: `paths.movieGenre`/`paths.seriesGenre` (`@/app/paths`), `genreIdByName`/`getMovieGenres`/`getTvGenres` (`@/lib/tmdb/genres`, Task 2), `Genre`/`MediaType` (`@/lib/types`).
- Produces:
  ```tsx
  export interface GenreChipLink { name: string; href: string | null }
  export function resolveGenreChips(names: string[], mediaType: MediaType, genres: Genre[]): GenreChipLink[]
  export default function GenreChips({ mediaType, names }: { mediaType: MediaType; names: string[] }): Promise<JSX.Element | null>  // async server component; renders nothing for an empty list
  ```

`resolveGenreChips` is exported and pure specifically so the name-to-href logic can be unit-tested without a fetch, mirroring how `EpisodeView.tsx` exports `findEpisodeNeighbours` for the same reason — the async component that calls it is verified by the build/smoke step in Task 4 and the visual harness in Task 5, not by RTL.

- [ ] **Step 1: Write the failing test**

`src/features/common/GenreChips.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { resolveGenreChips } from "@/features/common/GenreChips";
import type { Genre } from "@/lib/types";

const movieGenres: Genre[] = [
  { id: 28, name: "Action" },
  { id: 18, name: "Drama" },
];

describe("resolveGenreChips", () => {
  it("links a known movie genre name to /movies/genre/:id", () => {
    expect(resolveGenreChips(["Action"], "movie", movieGenres)).toEqual([
      { name: "Action", href: "/movies/genre/28" },
    ]);
  });

  it("links a known tv genre name to /series/genre/:id", () => {
    expect(resolveGenreChips(["Drama"], "tv", [{ id: 18, name: "Drama" }])).toEqual([
      { name: "Drama", href: "/series/genre/18" },
    ]);
  });

  it("matches names case-insensitively", () => {
    expect(resolveGenreChips(["action"], "movie", movieGenres)[0].href).toBe("/movies/genre/28");
  });

  it("leaves an unknown name without a href instead of dropping it", () => {
    expect(resolveGenreChips(["Made Up"], "movie", movieGenres)).toEqual([
      { name: "Made Up", href: null },
    ]);
  });

  it("preserves input order and count, including duplicates", () => {
    const result = resolveGenreChips(["Drama", "Action", "Drama"], "movie", movieGenres);
    expect(result.map((c) => c.name)).toEqual(["Drama", "Action", "Drama"]);
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/common/GenreChips.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `GenreChips.tsx`**

```tsx
import React from "react";
import Link from "next/link";
import { paths } from "@/app/paths";
import { genreIdByName, getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import type { Genre, MediaType } from "@/lib/types";

const CHIP_CLASSES =
  "rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/70 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white/90";

export interface GenreChipLink {
  name: string;
  href: string | null;
}

/** Pure so the id-resolution and href-building can be unit-tested without a fetch. */
export function resolveGenreChips(
  names: string[],
  mediaType: MediaType,
  genres: Genre[],
): GenreChipLink[] {
  return names.map((name) => {
    const id = genreIdByName(name, genres);
    return {
      name,
      href: id === undefined ? null : mediaType === "movie" ? paths.movieGenre(id) : paths.seriesGenre(id),
    };
  });
}

async function GenreChips({ mediaType, names }: { mediaType: MediaType; names: string[] }) {
  if (names.length === 0) return null;

  const genres = await (mediaType === "movie" ? getMovieGenres() : getTvGenres()).catch(
    (e: unknown) => {
      console.warn(`genre list unavailable for ${mediaType}`, e);
      return [] as Genre[];
    },
  );

  return (
    <ul className="flex flex-wrap gap-2">
      {resolveGenreChips(names, mediaType, genres).map(({ name, href }) => (
        <li key={name}>
          {href ? (
            <Link href={href} className={CHIP_CLASSES}>
              {name}
            </Link>
          ) : (
            <span className={CHIP_CLASSES}>{name}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export default GenreChips;
```
When the genre catalogue fails to load, `genres` is `[]`, so every name resolves to `href: null` and the row still renders as plain (unlinked) chips instead of vanishing — the names came from the already-fetched, required movie/show details, so they are still worth showing.

- [ ] **Step 4: Add `GenreChips` as the first child of `Container` on both detail views**

In `src/features/movies/MovieDetailsView.tsx`, add one import:
```tsx
import GenreChips from "@/features/common/GenreChips";
```
and insert one line immediately after the `Container` opening tag, i.e. directly before the existing `<Suspense fallback={<CastRowSkeleton />}>` line (do not change that line or anything else):
```tsx
      <Container className="flex flex-col gap-4 lg:gap-12">
        <GenreChips mediaType="movie" names={movie.genres} />

        <Suspense fallback={<CastRowSkeleton />}>
          <MovieCast id={id} />
        </Suspense>
```

In `src/features/series/SeriesDetailsView.tsx`, add the same import and insert `GenreChips` immediately after the `Container` opening tag, directly before the existing `<SeasonPicker seriesId={id} seasons={show.seasons} />` line (do not change that line or anything else):
```tsx
      <Container className="flex flex-col gap-4 lg:gap-12 ">
        <GenreChips mediaType="tv" names={show.genres} />

        <SeasonPicker seriesId={id} seasons={show.seasons} />
```
Both views already have `movie`/`show` in scope from the details fetch at the top of the function, and both already type `genres: string[]` on `MediaSummary`, so no other change is needed.

- [ ] **Step 5: Run tests, lint, tsc, build; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit && npm run build`

```bash
git add src/features/common/GenreChips.tsx src/features/common/GenreChips.test.tsx src/features/movies/MovieDetailsView.tsx src/features/series/SeriesDetailsView.tsx
git commit -m "feat(common): genre chips on movie and series detail pages"
```

---

### Task 4: `GenreGridView` and the two genre routes

**Files:**
- Create: `src/features/media/GenreGridView.tsx`, `src/app/movies/genre/[id]/page.tsx`, `loading.tsx`, `error.tsx`, `src/app/series/genre/[id]/page.tsx`, `loading.tsx`, `error.tsx`

**Interfaces:**
- Consumes: `discoverMovies`/`discoverTvShows` (`@/lib/tmdb/discover`, Task 1), `getMovieGenres`/`getTvGenres` (`@/lib/tmdb/genres`, Task 2), `TmdbError` (`@/lib/tmdb/client`), `MediaGrid` (`@/features/media/MediaGrid`), `Container`, `ListSkeleton`, `MediaType` (`@/lib/types`).
- Produces: `<GenreGridView mediaType={MediaType} genreId={number} page={number} />` (async server component).

The genre catalogue is fetched first and is **required**: a TMDB 404 maps to `notFound()`, any other error propagates to the route's `error.tsx` (same contract as `PersonView`/`SeasonView`); an id not present in that catalogue also maps to `notFound()`. The actual page of results is fetched inside `MediaGrid`'s own `<Suspense>`, exactly like `/movies?list=`/`/series?list=` already do.

- [ ] **Step 1: Implement `GenreGridView.tsx`**

```tsx
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { TmdbError } from "@/lib/tmdb/client";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import type { MediaType } from "@/lib/types";

async function GenreGridView({
  mediaType,
  genreId,
  page,
}: {
  mediaType: MediaType;
  genreId: number;
  page: number;
}) {
  const genres = await (mediaType === "movie" ? getMovieGenres() : getTvGenres()).catch(
    (e: unknown) => {
      if (e instanceof TmdbError && e.status === 404) notFound();
      throw e;
    },
  );

  const genre = genres.find((g) => g.id === genreId);
  if (!genre) notFound();

  const heading = `${genre.name} ${mediaType === "movie" ? "Movies" : "Series"}`;

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">{heading}</h1>
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={heading}
          fetchItems={() =>
            mediaType === "movie"
              ? discoverMovies({ genreId, page })
              : discoverTvShows({ genreId, page })
          }
          displayCount={21}
          showPagination
        />
      </Suspense>
    </Container>
  );
}

export default GenreGridView;
```
`pt-24 lg:pt-32` matches `PersonView.tsx`/`SeasonView.tsx`: no billboard sits behind this page, so the navbar needs editorial clearance. The `<h1>` and `MediaGrid`'s own `<h2>` title necessarily repeat the same text once — see Global Constraints for why that is accepted rather than worked around.

- [ ] **Step 2: Route files**

`src/app/movies/genre/[id]/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function MovieGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page } = await searchParams;

  // Validate the raw string first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and resolve the wrong genre.
  if (!/^\d+$/.test(id)) notFound();

  return <GenreGridView mediaType="movie" genreId={Number(id)} page={parsePage(page)} />;
}
```

`src/app/movies/genre/[id]/loading.tsx`:
```tsx
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <ListSkeleton itemsNumber={20} />
    </Container>
  );
}
```

`src/app/movies/genre/[id]/error.tsx`:
```tsx
"use client";
import { useEffect } from "react";
import Container from "@/components/Container";

export default function MovieGenreError({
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
      <p className="text-xl text-white">Could not load this genre right now.</p>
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
This mirrors `src/app/series/[id]/season/[seasonNumber]/error.tsx` exactly (the `useEffect` console log, the `bg-accent` button).

`src/app/series/genre/[id]/page.tsx` (identical to the movies route except `mediaType`):
```tsx
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function SeriesGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page } = await searchParams;

  if (!/^\d+$/.test(id)) notFound();

  return <GenreGridView mediaType="tv" genreId={Number(id)} page={parsePage(page)} />;
}
```

`src/app/series/genre/[id]/loading.tsx`: identical content to `src/app/movies/genre/[id]/loading.tsx`.

`src/app/series/genre/[id]/error.tsx`: identical to `src/app/movies/genre/[id]/error.tsx` except the component name `SeriesGenreError`.

- [ ] **Step 3: Build and smoke**

Run: `npm run lint && npx tsc --noEmit && npm test -- --run && npm run build`
Expected: the route table gains `/movies/genre/[id]` and `/series/genre/[id]`.
```bash
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
for p in "/movies/genre/28" "/movies/genre/28?page=2" "/series/genre/18" "/movies/genre/999999" "/movies/genre/abc"; do
  printf "%-28s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3100$p")"
done
curl -s "http://localhost:3100/movies/genre/28" | grep -o "Action Movies" | head -1
curl -s "http://localhost:3100/series/genre/18" | grep -o "Drama Series" | head -1
kill $(lsof -ti:3100)
```
Expected: `/movies/genre/28` 200 and contains "Action Movies"; `/movies/genre/28?page=2` 200; `/series/genre/18` 200 and contains "Drama Series"; `/movies/genre/999999` 404 (no such genre id); `/movies/genre/abc` 404 (fails the `^\d+$` guard).

- [ ] **Step 4: Commit**

```bash
git add src/features/media/GenreGridView.tsx \
  "src/app/movies/genre/[id]/page.tsx" "src/app/movies/genre/[id]/loading.tsx" "src/app/movies/genre/[id]/error.tsx" \
  "src/app/series/genre/[id]/page.tsx" "src/app/series/genre/[id]/loading.tsx" "src/app/series/genre/[id]/error.tsx"
git commit -m "feat(genre-browse): /movies/genre/[id] and /series/genre/[id] pages"
```

---

### Task 5: Visual harness: genre pages, chip and pagination checks, re-baseline the chips row

**Files:**
- Modify: `scripts/visual/shoot.mjs`, `scripts/visual/behavior.mjs`, `scripts/visual/README.md`, `scripts/visual/baseline/*`

- [ ] **Step 1: Add the two pages to `shoot.mjs`**

Find the season/episode literal pushes added by sub-project 3, currently the last two entries before the shoot loop:
```js
    pagesToShoot.push({ slug: 'series-1399-season-1', path: '/series/1399/season/1' });
    pagesToShoot.push({
      slug: 'series-1399-season-1-episode-1',
      path: '/series/1399/season/1/episode/1',
    });
```
and add immediately after them, still before `for (const def of pagesToShoot) {`:
```js
    pagesToShoot.push({ slug: 'movies-genre-28', path: '/movies/genre/28' });
    pagesToShoot.push({ slug: 'series-genre-18', path: '/series/genre/18' });
```
Page count goes 11 → 13, PNG count 33 → 39.

- [ ] **Step 2: Add two behavior checks to `behavior.mjs`**

The file has no checks array — it is a sequence of top-level `await test(name, viewport, fn)` calls; `name` begins with the check number, `viewport` is `D` (1440×900) or `M` (390×844), `fn` is `async (page) => string`, and `base` is in scope. The last existing check in this codebase state is **12** (`episode page shows guest stars and walks next/previous`); the shared brief reserves 13–14 for sub-project 4 (detail enrichment) and 15–16 for sub-project 5 (search), which are not present in this branch, so this plan's two checks are labelled **17** and **18** per that reservation and are appended directly after check 12 — the first check physically present after check 12 in this worktree, even though its label isn't contiguous with 12. Whoever merges 4 and 5 in first will have already appended 13–16 in the same spot; this plan's diff should land after them, still labelled 17/18. Append before the closing `await browser.close();` line:

```js
await test('17. genre chip on a movie page navigates client-side to its genre page', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const chip = page.locator('a[href^="/movies/genre/"]').first();
  const href = await chip.getAttribute('href');
  const label = (await chip.textContent())?.trim();
  await page.evaluate(() => { window.__marker = 'alive'; });
  await chip.click();
  await page.waitForURL(`**${href}`);
  const marker = await page.evaluate(() => window.__marker);
  const h1 = (await page.locator('h1').first().textContent())?.trim();
  if (marker !== 'alive' || !h1) throw new Error(`marker=${marker} h1=${h1}`);
  if (!label || !h1.includes(label)) throw new Error(`h1="${h1}" does not contain chip text "${label}"`);
  return `-> ${href} h1="${h1}" client-side`;
});

await test('18. genre page pagination advances to page=2 with a different first card', D, async (page) => {
  await page.goto(base + '/movies/genre/28', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const firstBefore = (await page.locator('h4.truncate').first().textContent())?.trim();
  const next = page.getByRole('button', { name: /next page button/i });
  if (!(await next.count())) throw new Error('no next control');
  await next.first().click();
  await page.waitForURL(/\/movies\/genre\/28.*[?&]page=2/, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const firstAfter = (await page.locator('h4.truncate').first().textContent())?.trim();
  if (!firstAfter || firstAfter === firstBefore) {
    throw new Error(`first card unchanged after paging: "${firstBefore}"`);
  }
  return `page=1 "${firstBefore}" -> page=2 "${firstAfter}" url=${new URL(page.url()).pathname}${new URL(page.url()).search}`;
});
```
`h4.truncate` is the title inside `MediaCard`, already relied on by checks 9/10 and by `shoot.mjs`'s own click-through fallback. The `next page button` accessible name and the `[?&]page=2` URL pattern match check 3 (`pagination next -> page=2`) exactly.

- [ ] **Step 3: Run the harness against the build**

```bash
npm run build
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3100
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
npm run visual:behavior -- http://localhost:3100
kill $(lsof -ti:3100)
cat scripts/visual/out/report/report.md
```
Expected: `movies-969681-*` and `series-51025-*` FAIL at all three viewports (the new chip row shifts everything below it down); `movies-genre-28-*` and `series-genre-18-*` reported as missing from the baseline; every other slug PASS. Behavior: 18/18, plus spa-nav 5/5 (unaffected). If `home` or a live-ranked list page fails, inspect the diff PNG per the README's live-data-drift section before deciding anything.

- [ ] **Step 4: Inspect and re-baseline**

Open `scripts/visual/out/report/movies-969681-1440.diff.png` and `series-51025-1440.diff.png` with the Read tool: the only new region must be the chip row directly under the billboard, with everything else shifted down unchanged. Also open `movies-genre-28-1440.png` and `series-genre-18-1440.png` from the candidate directory and confirm they show the "Action Movies"/"Drama Series" heading and a populated grid. Then:
```bash
cp scripts/visual/out/candidate/movies-969681-*.png \
   scripts/visual/out/candidate/series-51025-*.png \
   scripts/visual/out/candidate/movies-genre-28-*.png \
   scripts/visual/out/candidate/series-genre-18-*.png \
   scripts/visual/baseline/
node -e '
const fs=require("fs");
const b=JSON.parse(fs.readFileSync("scripts/visual/baseline/manifest.json"));
const c=JSON.parse(fs.readFileSync("scripts/visual/out/candidate/manifest.json"));
const take=new Set(["movies-969681","series-51025","movies-genre-28","series-genre-18"]);
b.pages=b.pages.filter(p=>!take.has(p.slug)).concat(c.pages.filter(p=>take.has(p.slug)));
fs.writeFileSync("scripts/visual/baseline/manifest.json",JSON.stringify(b,null,2));'
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
```
Expected: 39/39 PASS, Manifest differences: None.

- [ ] **Step 5: README and commit**

In `scripts/visual/README.md`: change the page count from 11 to 13 and the behavior count from 12 to 18 (wherever they are stated in the intro/running sections), add `/movies/genre/28` and `/series/genre/18` to the page list with a one-line note that they use the shared-brief's fixed genre ids (28 = Action, 18 = Drama) for stable slugs, and add a dated re-baseline entry:
```
2026-09-12 — Genre chips: movies-969681 and series-51025 re-baselined for the genre chip row added above the rest of each detail page's content.
```
```bash
git add scripts/visual/shoot.mjs scripts/visual/behavior.mjs scripts/visual/README.md scripts/visual/baseline
git commit -m "test(visual): cover genre browse pages and chip navigation; re-baseline detail pages for the chips row"
```

---

### Task 6: Docs

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Edit**

- Routes list (the `src/app/` line): add `/movies/genre/[id]`, `/series/genre/[id]`.
- `src/lib/tmdb/` line: add `discover.ts` to the parenthesised file list.
- Data flow: add one sentence: "Genre pages resolve the browsed genre id against the full genre catalogue (`getMovieGenres`/`getTvGenres`) before calling `discoverMovies`/`discoverTvShows`; an id absent from that catalogue maps to `notFound()`, the same as an unknown `?list=` kind. `GenreChips` re-resolves a detail page's already-fetched genre *names* back to ids via the same catalogue, since `MediaSummary.genres` stores names, not ids, and degrades to plain unlinked chips if that catalogue fetch fails."
- Commands: no change.

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: genre browse routes and chip-to-id resolution"
```

---

## Merge notes

Files this plan edits that are also touched, or read, by the other parallel sub-projects:

- **`src/features/movies/MovieDetailsView.tsx`** (Task 3): adds one new line, `<GenreChips mediaType="movie" names={movie.genres} />` (plus a blank line), as the first child of `<Container className="flex flex-col gap-4 lg:gap-12">`, immediately before the existing `<Suspense fallback={<CastRowSkeleton />}>` line. No existing line is changed. Per the shared brief's target order (`[6: GenreChips] → [4: MovieFacts] → Cast → Trailers → [4: WatchProviders] → [4: Reviews] → Similar → [4: Collection]`), sub-project 4's `MovieFacts` block lands **between** this new `GenreChips` line and the `<Suspense fallback={<CastRowSkeleton />}>` line it currently precedes — i.e. after this plan merges, that `Suspense` line is still the next thing after `GenreChips` until 4 merges its own block in between.
- **`src/features/series/SeriesDetailsView.tsx`** (Task 3): adds one new line, `<GenreChips mediaType="tv" names={show.genres} />` (plus a blank line), as the first child of `<Container className="flex flex-col gap-4 lg:gap-12 ">`, immediately before the existing `<SeasonPicker seriesId={id} seasons={show.seasons} />` line. No existing line is changed. Sub-project 4's `SeriesFacts` block lands between this `GenreChips` line and the `SeasonPicker` line for the same reason.
- **`scripts/visual/shoot.mjs`**: appends two `pagesToShoot.push({...})` calls immediately after the season/episode pushes from sub-project 3 (`series-1399-season-1`, `series-1399-season-1-episode-1`) and before the shoot loop. Sub-projects 4 and 5 append their own pages at the same spot; whichever merges last simply appends after what's already there — the insertion point is "immediately before `for (const def of pagesToShoot) {`", stable regardless of merge order.
- **`scripts/visual/behavior.mjs`**: appends two `await test(...)` calls labelled 17 and 18, immediately before `await browser.close();`, following whatever 4 (13–14) and 5 (15–16) already appended there.
- **`scripts/visual/README.md`**: updates the page/behavior counts and appends a dated re-baseline note; each sub-project's edit to the counts is a small numeric bump that will conflict textually with the others' if merged out of order, but is trivial to resolve (sum the increments) since each plan states its own before/after numbers.
- **`scripts/visual/baseline/*`**: adds new PNGs/manifest rows for `movies-genre-28`/`series-genre-18` and replaces the `movies-969681`/`series-51025` rows for the chip-row change only. Sub-project 4 also re-baselines `movies-969681`/`series-51025` (for `MovieFacts`/`SeriesFacts`), and will do so again after this plan's baseline is in place if it merges after — each plan's Task 4/5 already says to inspect the diff before re-baselining, which is exactly the mechanism that keeps this safe regardless of order.
- **`CLAUDE.md`** (Task 6): additive lines only, in the existing "Routes", "`src/lib/tmdb/`" and "Data flow" spots. No conflict expected beyond ordinary line-adjacent merge noise.

Files this plan owns exclusively and no other parallel sub-project touches: `src/lib/tmdb/discover.ts`, `src/lib/tmdb/genres.ts` (the appended block only — sub-project 4 does not touch this file), `src/features/common/GenreChips.tsx`, `src/features/media/GenreGridView.tsx`, and both `app/movies/genre/[id]/*` / `app/series/genre/[id]/*` route trees.

---

## Self-review

- **Spec coverage.** Section 2 row 6 asks for `/movies/genre/[id]`, `/series/genre/[id]` ✔ T4. Section 3.2 `lib/tmdb/discover.ts` with `movies({genreId,page})`/`series({genreId,page})` ✔ T1 (named `discoverMovies`/`discoverTvShows` — a naming deviation from the spec's sketch, matching the existing codebase's naming style, e.g. `getMovieDetails` not `movies.details`); `features/common/GenreChips` ✔ T3. Section 4 row `/movies/genre/[id]?page=`, `/series/genre/[id]?page=`: genre name heading ✔ T4 (raw `<h1>`, `Heading` cannot render one), grid ✔ T4 (`MediaGrid`, `displayCount=21`, `showPagination`), Pagination ✔ T4 (via `MediaGrid`'s existing `showPagination`, no new pagination code); required data = discover + genre list ✔ T4. Navigation changes: "Genre chips on detail pages link to the genre routes" ✔ T3. Section 7 tests: mappers/pure functions against fixtures ✔ T1/T2/T3, harness extended and re-baselined ✔ T5.
- **Deviations from the shared brief, and why.** (1) No `lib/types/discover.ts`: `Paginated<MovieSummary>`/`Paginated<TvShowSummary>` and `Genre[]` already say everything needed; a new file with no new type would be a placeholder. (2) `types.raw.ts` is untouched: `/discover/*` responses match `RawMovieSummary`/`RawTvSummary` exactly, and the genre catalogue is already `RawGenreList`. (3) `GenreGridView` is not RTL-tested directly, matching the established precedent for async, data-fetching "View" compositions in this codebase (`PersonView`, `SeasonView`, `EpisodeView`, none of which have a `.test.tsx`) — it is instead verified by the Task 4 curl smoke test and the Task 5 visual harness; only the pure logic it depends on (`genreIdByName`, `resolveGenreChips`) is unit-tested. (4) The genre page shows both a raw `<h1>` and `MediaGrid`'s own `<h2>` title with identical text: `MediaGrid`'s `title` prop is mandatory, `MediaGrid` is not a file this plan owns (only sub-project 1's foundation work does), and the page has exactly one section, so there is no non-duplicate text to give it — documented in Global Constraints as an accepted, cheap redundancy rather than a bug.
- **Placeholders:** none. No TODO/TBD/"similar to" anywhere in the code.
- **Type consistency:** `Genre` (`lib/types/common.ts`, pre-existing) flows from `getMovieGenres`/`getTvGenres` (T2) into `genreIdByName` (T2), `resolveGenreChips`/`GenreChips` (T3), and `GenreGridView`'s `genres.find(...)` (T4) without any new type or cast. `Paginated<MovieSummary>`/`Paginated<TvShowSummary>` from `discoverMovies`/`discoverTvShows` (T1) plug directly into `MediaGrid`'s `fetchItems: () => Promise<Paginated<MediaSummary>>` (T4), the same covariant-assignment pattern already used by `/movies?list=`/`/series?list=` with `getMovies`/`getTvShows`. `MediaType` (`lib/types/common.ts`, pre-existing) is the shared discriminator across `GenreChips`, `GenreGridView`, and both route `page.tsx` files. `paths.movieGenre`/`paths.seriesGenre` (pre-existing, pre-tested) are the only place either genre href is constructed.
- **Harness:** page count 11 → 13 (39 PNGs), behavior checks 12 → 18 (labelled 17/18 per the shared brief's reservation, appended directly after 12 in this worktree). `movies-969681-*`/`series-51025-*` re-baselined for the chip row only; `movies-genre-28`/`series-genre-18` are new baselines.
