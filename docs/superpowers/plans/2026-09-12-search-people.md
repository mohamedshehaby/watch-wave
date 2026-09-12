# Search Palette and People Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Ctrl/Cmd+K command palette backed by a new `/api/search` Route Handler, a `/people` popular-people grid, and a key-crew row ("Directed by" / "Written by" / "Created by") on both detail pages, plus the Navbar entries that reach them.

**Architecture:** Three independent slices. (1) **Data**: `lib/tmdb/people.ts` gains `getPopularPeople`, `lib/tmdb/credits.ts` gains `getMovieKeyCrew` over `/movie/{id}/credits`'s previously-dropped `crew` array, and `lib/tmdb/series.ts` starts mapping `/tv/{id}`'s `created_by` and `networks` onto `TvShowDetails`; the two new domain types (`CrewMember`, `Network`) live in a new client-safe `src/lib/types/crew.ts`. (2) **Palette**: `app/api/search/route.ts` wraps the existing `searchMulti` in a JSON endpoint; `features/search/paletteRows.ts` is a pure row/keyboard-index module; `features/search/CommandPaletteSearch.tsx` is the testable input + `useQuery` + `role="listbox"` results; `CommandPaletteDialog.tsx` is a thin HeroUI `Modal` shell (same shape as the existing `AuthModal.tsx`); `CommandPalette.tsx` owns the open state, the global Cmd/Ctrl+K listener and the `Kbd` trigger mounted in the Navbar's desktop search slot. (3) **People**: `features/people/{PeopleGrid,PeopleView}.tsx` + `app/people/{page,loading,error}.tsx` reusing the existing `PersonCard` and `Pagination`, reached from a new Navbar "People" link.

**Tech Stack:** Next.js 16 App Router (Route Handlers), React 19, TypeScript 5.9, Tailwind 4, HeroUI v3 (`Modal`, `Kbd`), TanStack React Query 5, Vitest + RTL, Playwright harness in `scripts/visual/`.

**Spec:** `docs/superpowers/specs/2026-09-12-discovery-and-polish-design.md` — everything marked **B**: §3.2 rows `people.ts`/`credits.ts`/`series.ts`, §3.3 rows `/api/search` and `/people`, §3.4 slot 3 (`KeyCrew`), §3.5 "B: Search palette and people", §4 (`/api/search` error mapping), §5 (testing bar), §6 (docs).
**Shared brief (binding for ownership and merge order):** the Discovery & Polish planning brief — sub-project **B**, merged third (D → A → B → C).

## Global Constraints

- Branch: `feat/search-people`, branched from `program/discovery-polish` at `2214730`, developed in its own git worktree under `.worktrees/`. **Never** commit to `main` or to `program/discovery-polish`. Never run `git reset`, `git rebase`, `git commit --amend` or any other history rewrite on this branch.
- Three sibling branches (`feat/discovery` = A, `feat/detail-depth` = C, `feat/quality` = D) are being built **at the same time** from the same base commit. Put every new piece of logic in a **new file**. Shared files get small, additive, clearly delimited edits, each its own step, each quoting the neighbouring existing line so the merge agent can place it. The full list is in "Merge notes" at the end — read it before touching any shared file.
- Env var names stay exactly `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY`. `TMBD_*` is misspelled on purpose; never rename it. Never expose `TMDB_API_KEY` to the client — the palette talks to `/api/search`, never to TMDB.
- TMDB is fetched only from Server Components **or Route Handlers**, always through `tmdbFetch()` (`src/lib/tmdb/client.ts`). Raw TMDB shapes stay in `src/lib/tmdb/types.raw.ts`; nothing outside `src/lib/tmdb` imports it. Mappers are pure and unit-tested against committed fixtures in `src/lib/tmdb/__fixtures__/`.
- Client components import only `@/lib/types` and `@/lib/tmdb/images` from the data layer. `src/lib/types/crew.ts` is therefore client-safe: no `tmdbFetch`, no `types.raw` import.
- Every internal href comes from `src/app/paths.ts`. This plan adds exactly one builder, `paths.people(page?)`, at the **end** of the object, with a `paths.test.ts` case.
- Required vs optional data (spec §4): **optional** — key crew (catches, `console.warn`, renders nothing, in its own `Suspense`). **Required** — the `/people` list (errors reach `app/people/error.tsx`; `/person/popular` has no 404 case, so `PeopleView` never calls `notFound()`).
- `/api/search` never throws to the client: blank `q` → HTTP 200 empty page; `TmdbError` → HTTP 502 `{ "error": "upstream" }`; anything else → HTTP 500 `{ "error": "internal" }`. The palette renders "Search is unavailable" for any non-OK response.
- HeroUI v3 only through the heroui-react MCP. **Every task that writes a HeroUI component must first run `mcp__heroui-react__get_component_docs` for that component** and must not write v3 API from memory. The API snapshots quoted in Tasks 7 (`Modal`, `Kbd`) were taken from that tool while this plan was written; re-check before writing, and if the API has moved, follow the tool, not this plan.
- `Heading` only implements `as="h2"` — `as="h1"` renders an empty element and drops its children. Page titles use a raw `<h1>` (see `PersonHero.tsx`, `SeasonView.tsx`).
- Interactive HeroUI/React Aria overlays are **not** unit-tested in this repo; the precedent is `FavoriteButton.test.tsx`, which mocks `@/features/auth/AuthModal` out entirely. This plan follows it: `CommandPaletteDialog.tsx` (the `Modal` shell) has no unit test and is mocked in `CommandPalette.test.tsx`; everything testable lives in `CommandPaletteSearch.tsx` and `paletteRows.ts`, and the real overlay is covered by Playwright checks 25–26 in Task 9.
- No new npm dependencies. `@tanstack/react-query`, `react-icons`, `next/image`, `next/link` and `@heroui/react` are all already dependencies.
- Commit after every task with the message given. Trailer on **every** commit:
  ```
  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Tasks 5, 8 and 9 also run `npm run build`. There is no `typecheck` script; use `npx tsc --noEmit`. `npm test` alone starts Vitest in watch mode — always pass `-- --run`.
- Stage explicit paths only; verify each commit with `git show --stat HEAD`.
- The project path contains a space: always quote `"/Users/moshehaby/Projects/Next JS/watch-wave"`.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `src/lib/tmdb/types.raw.ts` | append block `// --- B: search palette and people ---`: `RawPersonSummary`, `RawCrewMember`, `RawCreditsWithCrew`, `RawCreatedBy`, `RawNetwork`, `RawTvDetailsWithCredits` | 1 |
| `src/lib/types/crew.ts`, `src/lib/types/index.ts` | `CrewMember`, `Network`, `CREATOR_JOB`, `CREW_GROUPS`; one barrel line | 1 |
| `src/lib/tmdb/search.ts` | export the existing private `mapKnownFor` (one word) | 1 |
| `src/lib/tmdb/people.ts`, `people.test.ts` | `mapPersonSummary`, `getPopularPeople` | 1 |
| `src/lib/tmdb/__fixtures__/person-popular-1.json` | recorded `/person/popular` response | 1 |
| `src/lib/tmdb/credits.ts`, `credits.test.ts` | `KEY_CREW_JOBS`, `KEY_CREW_LIMIT`, `mapCrewMember`, `mapKeyCrew`, `getMovieKeyCrew` | 2 |
| `src/lib/tmdb/series.ts`, `series.test.ts`, `src/lib/types/series.ts` | `creators` + `networks` on `TvShowDetails` | 3 |
| `src/lib/tmdb/__fixtures__/tv-details-1399.json` | `/tv/1399` — a show with a non-empty `created_by` | 3 |
| `src/features/common/KeyCrew.tsx`, `KeyCrew.test.tsx` | grouped crew row | 4 |
| `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx` | mount `KeyCrew` in §3.4 slot 3 | 4 |
| `src/app/api/search/route.ts`, `route.test.ts` | JSON search endpoint | 5 |
| `src/features/search/paletteRows.ts`, `paletteRows.test.ts` | pure row building + active-index wrapping | 6 |
| `src/features/search/CommandPaletteSearch.tsx`, `CommandPaletteSearch.test.tsx` | input, debounce, `useQuery`, listbox, keyboard flow | 6 |
| `src/features/search/CommandPaletteDialog.tsx` | HeroUI `Modal` shell | 7 |
| `src/features/search/CommandPalette.tsx`, `CommandPalette.test.tsx` | open state, Cmd/Ctrl+K, `Kbd` trigger | 7 |
| `src/components/Navbar.tsx` | + palette trigger in the desktop search slot (Task 7); + "People" li (Task 8) | 7, 8 |
| `src/app/paths.ts`, `src/app/paths.test.ts` | `paths.people(page?)` | 8 |
| `src/features/people/PeopleGrid.tsx`, `PeopleGrid.test.tsx`, `PeopleView.tsx` | popular-people grid + page composition | 8 |
| `src/app/people/page.tsx`, `loading.tsx`, `error.tsx` | `/people` route | 8 |
| `scripts/visual/shoot.mjs`, `behavior.mjs`, `README.md`, `baseline/*` | + `people` slug, checks 25–28, re-baseline | 9 |
| `CLAUDE.md` | routes, layout, data flow | 10 |

---

### Task 1: Crew/Network types, raw shapes, and `getPopularPeople`

**Files:**
- Create: `src/lib/types/crew.ts`, `src/lib/tmdb/__fixtures__/person-popular-1.json`
- Modify: `src/lib/tmdb/types.raw.ts`, `src/lib/types/index.ts`, `src/lib/tmdb/search.ts`, `src/lib/tmdb/people.ts`, `src/lib/tmdb/people.test.ts`

**Interfaces:**
- Consumes: `tmdbFetch` (`@/lib/tmdb/client`), the existing private `mapKnownFor` and `KNOWN_FOR_LIMIT` (`@/lib/tmdb/search`), `PersonSummary`, `Paginated` (`@/lib/types`), `RawKnownFor`, `RawCredits`, `RawTvDetails`, `RawPaginated` (`@/lib/tmdb/types.raw`).
- Produces:
  ```ts
  // @/lib/types (from ./crew)
  export interface CrewMember { id: number; name: string; job: string; profilePath: string | null }
  export interface Network { id: number; name: string; logoPath: string | null }
  export interface CrewGroup { label: string; jobs: string[] }
  export const CREATOR_JOB: string;          // "Creator"
  export const CREW_GROUPS: CrewGroup[];     // Directed by / Written by / Created by
  // @/lib/tmdb/search
  export function mapKnownFor(raw: RawKnownFor[] | undefined): string[]
  // @/lib/tmdb/people
  export function mapPersonSummary(raw: RawPersonSummary): PersonSummary
  export async function getPopularPeople(page?: number): Promise<Paginated<PersonSummary>>
  // @/lib/tmdb/types.raw
  export interface RawPersonSummary { id: number; name: string; profile_path: string | null; known_for_department?: string | null; known_for?: RawKnownFor[] }
  export interface RawCrewMember { id: number; name: string; job: string; department: string; credit_id: string; profile_path: string | null }
  export interface RawCreditsWithCrew extends RawCredits { crew: RawCrewMember[] }
  export interface RawCreatedBy { id: number; credit_id: string; name: string; gender: number | null; profile_path: string | null }
  export interface RawNetwork { id: number; name: string; logo_path: string | null; origin_country: string }
  export interface RawTvDetailsWithCredits extends RawTvDetails { created_by: RawCreatedBy[]; networks: RawNetwork[] }
  ```

`PersonSummary` **already exists** in `src/lib/types/search.ts` (added by the search sub-project) with exactly the fields spec §3.2 lists. Do not move it, redeclare it, or add a second copy to `person.ts`.

- [ ] **Step 1: Record the `/person/popular` fixture**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/person/popular?api_key=$TMDB_API_KEY&language=en-US&page=1" > $F/person-popular-1.json
grep -l "$TMDB_API_KEY" $F/person-popular-1.json && echo LEAK || echo "fixture clean"
node -e '
const j = require("./src/lib/tmdb/__fixtures__/person-popular-1.json");
console.log("keys:", Object.keys(j).join(","));
console.log("results:", j.results.length, "| total_pages:", j.total_pages);
const first = j.results[0];
console.log("first person fields:", Object.keys(first).join(","));
console.log("known_for media_types:", (first.known_for || []).map((k) => k.media_type).join(","));
const tv = j.results.flatMap((p) => p.known_for || []).find((k) => k.media_type === "tv");
console.log("has a tv known_for entry (uses .name, not .title):", Boolean(tv), tv ? tv.name : "");'
```
Expected: `fixture clean`; `keys: page,results,total_pages,total_results`; 20 results; each person carries `id`, `name`, `profile_path`, `known_for_department`, `known_for`; `known_for` entries carry `media_type` with `title` for movies and `name` for tv — the exact shape the existing `RawKnownFor` already models, which is why `mapKnownFor` can be reused instead of re-written.

If the `LEAK` branch prints, delete the fixture, do **not** commit it, and re-record without the key in the URL.

- [ ] **Step 2: Append the raw types**

Append to the end of `src/lib/tmdb/types.raw.ts` (the file currently ends with the `// --- search ---` block's `RawSearchMultiResult`; this is a pure append, no existing line is touched):

```ts

// --- B: search palette and people ---

/**
 * One entry of /person/popular.results. This is the same person shape
 * /search/multi returns, minus `media_type` — the endpoint is person-only, so
 * TMDB does not tag the rows.
 */
export interface RawPersonSummary {
  id: number;
  name: string;
  profile_path: string | null;
  known_for_department?: string | null;
  known_for?: RawKnownFor[];
}

/** One entry of /{movie,tv}/{id}/credits.crew. */
export interface RawCrewMember {
  id: number;
  name: string;
  job: string;
  department: string;
  credit_id: string;
  profile_path: string | null;
}

/**
 * /movie/{id}/credits including the `crew` array that `RawCredits` omits.
 * Declared as an extension rather than a field added to `RawCredits` so the
 * existing cast-only consumers (and the parallel sub-project branches) keep
 * compiling against the narrower shape untouched.
 */
export interface RawCreditsWithCrew extends RawCredits {
  crew: RawCrewMember[];
}

/** One entry of /tv/{id}.created_by. TMDB sends no `job` here — the mapper
 * supplies the literal CREATOR_JOB so creators and movie crew share one type. */
export interface RawCreatedBy {
  id: number;
  credit_id: string;
  name: string;
  gender: number | null;
  profile_path: string | null;
}

/** One entry of /tv/{id}.networks. */
export interface RawNetwork {
  id: number;
  name: string;
  logo_path: string | null;
  origin_country: string;
}

/** /tv/{id} plus the two arrays this sub-project starts mapping. Same
 * extension-not-mutation reasoning as RawCreditsWithCrew. */
export interface RawTvDetailsWithCredits extends RawTvDetails {
  created_by: RawCreatedBy[];
  networks: RawNetwork[];
}
```

- [ ] **Step 3: Add the domain types**

Create `src/lib/types/crew.ts`:
```ts
/**
 * A credited crew member. `job` is TMDB's raw job string for movies
 * ("Director" | "Writer" | "Screenplay" | "Story") and the literal
 * `CREATOR_JOB` for a series' `created_by` entries, which TMDB sends with no
 * job of their own — one type covers both so `KeyCrew` has a single input.
 */
export interface CrewMember {
  id: number;
  name: string;
  job: string;
  profilePath: string | null;
}

/** A TV network (`/tv/{id}.networks`). Consumed by sub-project C's NetworkRow. */
export interface Network {
  id: number;
  name: string;
  logoPath: string | null;
}

export interface CrewGroup {
  label: string;
  jobs: string[];
}

/** The synthetic job given to a series' `created_by` entries. */
export const CREATOR_JOB = "Creator";

/**
 * The crew `KeyCrew` renders, one heading per group, in this order. This is
 * the single source of truth for both halves of the feature: `credits.ts`
 * derives the jobs it asks TMDB for from this list, so the fetch side and the
 * render side can never drift apart.
 */
export const CREW_GROUPS: CrewGroup[] = [
  { label: "Directed by", jobs: ["Director"] },
  { label: "Written by", jobs: ["Writer", "Screenplay", "Story"] },
  { label: "Created by", jobs: [CREATOR_JOB] },
];
```

`src/lib/types/index.ts` gains one line at the end (no existing line changes):
```ts
export * from "./common";
export * from "./movie";
export * from "./series";
export * from "./person";
export * from "./enrichment";
export * from "./search";
export * from "./crew";
```

- [ ] **Step 4: Export `mapKnownFor` from `search.ts`**

In `src/lib/tmdb/search.ts`, the helper is currently private:
```ts
function mapKnownFor(raw: RawKnownFor[] | undefined): string[] {
```
Add the keyword `export` and nothing else:
```ts
export function mapKnownFor(raw: RawKnownFor[] | undefined): string[] {
```
`/person/popular` returns the same `known_for` array `/search/multi` does, so `getPopularPeople` reuses this helper (including `KNOWN_FOR_LIMIT = 3`) instead of duplicating the movie-title/tv-name fallback and the cap.

- [ ] **Step 5: Write the failing tests**

Append to `src/lib/tmdb/people.test.ts`. Its existing import block is:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import personFixture from "./__fixtures__/person-287.json";
import creditsFixture from "./__fixtures__/person-287-combined-credits.json";
import movieGenres from "./__fixtures__/genres-movie.json";
import tvGenres from "./__fixtures__/genres-tv.json";
import { getPerson, getPersonFilmography, mapFilmography, mapPerson } from "@/lib/tmdb/people";
import type { RawCombinedCredit, RawCombinedCredits, RawPerson } from "@/lib/tmdb/types.raw";
```
Change those last two import lines to add the new symbols, add one fixture import, and add one `const` next to the existing ones:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import personFixture from "./__fixtures__/person-287.json";
import creditsFixture from "./__fixtures__/person-287-combined-credits.json";
import popularFixture from "./__fixtures__/person-popular-1.json";
import movieGenres from "./__fixtures__/genres-movie.json";
import tvGenres from "./__fixtures__/genres-tv.json";
import {
  getPerson, getPersonFilmography, getPopularPeople, mapFilmography, mapPerson, mapPersonSummary,
} from "@/lib/tmdb/people";
import type {
  RawCombinedCredit, RawCombinedCredits, RawPaginated, RawPerson, RawPersonSummary,
} from "@/lib/tmdb/types.raw";
```
and, next to the existing `const rawPerson = ...` lines:
```ts
const rawPopular = popularFixture as unknown as RawPaginated<RawPersonSummary>;
```

Then append these two `describe` blocks at the end of the file:
```ts
describe("mapPersonSummary", () => {
  it("maps a recorded /person/popular entry to a PersonSummary", () => {
    const raw = rawPopular.results[0];
    expect(mapPersonSummary(raw)).toEqual({
      id: raw.id,
      name: raw.name,
      profilePath: raw.profile_path,
      knownForDepartment: raw.known_for_department ?? null,
      knownFor: (raw.known_for ?? [])
        .map((k) => (k.media_type === "movie" ? k.title : k.name))
        .filter((t): t is string => Boolean(t))
        .slice(0, 3),
    });
  });

  it("defaults a missing photo, department and known-for list", () => {
    expect(mapPersonSummary({ id: 1, name: "Nobody", profile_path: null })).toEqual({
      id: 1,
      name: "Nobody",
      profilePath: null,
      knownForDepartment: null,
      knownFor: [],
    });
  });

  it("caps known-for at three titles and uses name for tv entries", () => {
    expect(
      mapPersonSummary({
        id: 2,
        name: "Busy Person",
        profile_path: "/p.jpg",
        known_for_department: "Acting",
        known_for: [
          { media_type: "movie", title: "One" },
          { media_type: "tv", name: "Two" },
          { media_type: "movie", title: "Three" },
          { media_type: "movie", title: "Four" },
        ],
      }).knownFor,
    ).toEqual(["One", "Two", "Three"]);
  });
});

describe("getPopularPeople", () => {
  it("fetches /person/popular and returns a Paginated<PersonSummary>", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawPopular });
    vi.stubGlobal("fetch", fetchMock);

    const page = await getPopularPeople(2);

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/person/popular");
    expect(url).toContain("page=2");
    expect(page.items).toHaveLength(rawPopular.results.length);
    expect(page.items[0]).toEqual(mapPersonSummary(rawPopular.results[0]));
    expect(page.page).toBe(rawPopular.page);
    expect(page.totalPages).toBe(rawPopular.total_pages);
    expect(page.totalResults).toBe(rawPopular.total_results);
  });

  it("defaults to page 1", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawPopular });
    vi.stubGlobal("fetch", fetchMock);
    await getPopularPeople();
    expect(String(fetchMock.mock.calls[0][0])).toContain("page=1");
  });
});
```

- [ ] **Step 6: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/people.test.ts`
Expected: FAIL — `getPopularPeople` / `mapPersonSummary` are not exported from `@/lib/tmdb/people`.

- [ ] **Step 7: Implement in `people.ts`**

`src/lib/tmdb/people.ts`'s current import block is:
```ts
import { tmdbFetch } from "./client";
import { genreNames, getMovieGenreMap, getTvGenreMap, type GenreMap } from "./genres";
import type { RawCombinedCredit, RawCombinedCredits, RawPerson } from "./types.raw";
import type { Filmography, FilmographyCredit, Person } from "@/lib/types";
```
Replace it with:
```ts
import { tmdbFetch } from "./client";
import { genreNames, getMovieGenreMap, getTvGenreMap, type GenreMap } from "./genres";
import { mapKnownFor } from "./search";
import type {
  RawCombinedCredit, RawCombinedCredits, RawPaginated, RawPerson, RawPersonSummary,
} from "./types.raw";
import type { Filmography, FilmographyCredit, Paginated, Person, PersonSummary } from "@/lib/types";
```

Append to the end of the file:
```ts
/** One /person/popular row as the card-level `PersonSummary` the UI renders.
 * Identical output to the person arm of `mapSearchHit`, which is why it shares
 * `mapKnownFor`: a person must look the same in the palette and on /people. */
export function mapPersonSummary(raw: RawPersonSummary): PersonSummary {
  return {
    id: raw.id,
    name: raw.name,
    profilePath: raw.profile_path,
    knownForDepartment: raw.known_for_department ?? null,
    knownFor: mapKnownFor(raw.known_for),
  };
}

export async function getPopularPeople(page = 1): Promise<Paginated<PersonSummary>> {
  const raw = await tmdbFetch<RawPaginated<RawPersonSummary>>("/person/popular", { page });
  return {
    items: raw.results.map(mapPersonSummary),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}
```

- [ ] **Step 8: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/lib/tmdb/types.raw.ts src/lib/types/crew.ts src/lib/types/index.ts \
  src/lib/tmdb/search.ts src/lib/tmdb/people.ts src/lib/tmdb/people.test.ts \
  src/lib/tmdb/__fixtures__/person-popular-1.json
git commit -m "feat(tmdb): popular people, plus CrewMember/Network domain types"
```

---

### Task 2: `getMovieKeyCrew`

**Files:**
- Modify: `src/lib/tmdb/credits.ts`, `src/lib/tmdb/credits.test.ts`

**Interfaces:**
- Consumes: `tmdbFetch` (`./client`), `RawCrewMember`, `RawCreditsWithCrew` (`./types.raw`), `CREATOR_JOB`, `CREW_GROUPS`, `CrewMember` (`@/lib/types`) — all from Task 1.
- Produces:
  ```ts
  // @/lib/tmdb/credits
  export const KEY_CREW_JOBS: string[];   // ["Director","Writer","Screenplay","Story"]
  export const KEY_CREW_LIMIT: number;    // 6
  export function mapCrewMember(raw: RawCrewMember): CrewMember
  export function mapKeyCrew(raw: RawCreditsWithCrew, limit?: number): CrewMember[]
  export async function getMovieKeyCrew(id: string | number): Promise<CrewMember[]>
  ```

No new fixture: `getMovieCast` already hits `/movie/{id}/credits`, and the committed `movie-credits-969681.json` is the **whole** response — it holds a 312-entry `crew` array containing one `Director` (Destin Daniel Cretton, id `1144604`) and two `Writer`s (Erik Sommers `1350918`, Chris McKenna `1246890`). Verify that before writing the test:

- [ ] **Step 1: Confirm the existing fixture carries the crew**

```bash
node -e '
const c = require("./src/lib/tmdb/__fixtures__/movie-credits-969681.json");
const jobs = ["Director", "Writer", "Screenplay", "Story"];
console.log("has crew array:", Array.isArray(c.crew), "| length:", (c.crew || []).length);
console.log("key crew:", (c.crew || []).filter((p) => jobs.includes(p.job))
  .map((p) => p.id + " " + p.name + " (" + p.job + ")").join(" | "));'
```
Expected: `has crew array: true | length: 312` and exactly `1144604 Destin Daniel Cretton (Director) | 1350918 Erik Sommers (Writer) | 1246890 Chris McKenna (Writer)`. If the fixture has been re-recorded and the names differ, update the id/name literals in Step 2's first test to match what this command prints — the shape assertions (`jobs`, ordering, dedupe, cap) stay as written.

- [ ] **Step 2: Write the failing test**

Change `src/lib/tmdb/credits.test.ts`'s import lines 4–5 from:
```ts
import { CAST_LIMIT, getMovieCast, getTvShowCast, mapCast, mapCastMember } from "@/lib/tmdb/credits";
import type { RawCredits } from "@/lib/tmdb/types.raw";
```
to:
```ts
import {
  CAST_LIMIT, KEY_CREW_JOBS, KEY_CREW_LIMIT, getMovieCast, getMovieKeyCrew, getTvShowCast,
  mapCast, mapCastMember, mapCrewMember, mapKeyCrew,
} from "@/lib/tmdb/credits";
import type { RawCredits, RawCreditsWithCrew, RawCrewMember } from "@/lib/tmdb/types.raw";
```
and add, next to the existing `const rawMovie` / `const rawTv` lines:
```ts
const rawMovieFull = movieCredits as unknown as RawCreditsWithCrew;

const crew = (over: Partial<RawCrewMember>): RawCrewMember => ({
  id: 1, name: "A Person", job: "Director", department: "Directing",
  credit_id: "c1", profile_path: null, ...over,
});
```

Append these `describe` blocks at the end of the file:
```ts
describe("mapKeyCrew", () => {
  it("keeps only the key jobs from the recorded credits, directors first", () => {
    const result = mapKeyCrew(rawMovieFull);
    expect(result.map((m) => m.job)).toEqual(["Director", "Writer", "Writer"]);
    expect(result[0]).toEqual({
      id: 1144604,
      name: "Destin Daniel Cretton",
      job: "Director",
      profilePath: "/wtA2EtkvCyxu4oWECzqAF7G8IZH.jpg",
    });
    expect(result.every((m) => KEY_CREW_JOBS.includes(m.job))).toBe(true);
  });

  it("orders groups by KEY_CREW_JOBS regardless of TMDB's crew order", () => {
    const raw: RawCreditsWithCrew = {
      id: 1,
      cast: [],
      crew: [
        crew({ id: 4, name: "Storyteller", job: "Story" }),
        crew({ id: 3, name: "Scribe", job: "Screenplay" }),
        crew({ id: 2, name: "Writer Person", job: "Writer" }),
        crew({ id: 1, name: "Director Person", job: "Director" }),
      ],
    };
    expect(mapKeyCrew(raw).map((m) => m.name)).toEqual([
      "Director Person", "Writer Person", "Scribe", "Storyteller",
    ]);
  });

  it("drops jobs outside the key list", () => {
    const raw: RawCreditsWithCrew = {
      id: 1,
      cast: [],
      crew: [crew({ id: 9, name: "Producer Person", job: "Producer" })],
    };
    expect(mapKeyCrew(raw)).toEqual([]);
  });

  it("keeps one row per person, ranked by their highest-ranking job", () => {
    const raw: RawCreditsWithCrew = {
      id: 1,
      cast: [],
      crew: [
        crew({ id: 7, name: "Dual Role", job: "Screenplay", credit_id: "a" }),
        crew({ id: 7, name: "Dual Role", job: "Writer", credit_id: "b" }),
      ],
    };
    expect(mapKeyCrew(raw)).toEqual([
      { id: 7, name: "Dual Role", job: "Writer", profilePath: null },
    ]);
  });

  it("caps at KEY_CREW_LIMIT", () => {
    expect(KEY_CREW_LIMIT).toBe(6);
    const raw: RawCreditsWithCrew = {
      id: 1,
      cast: [],
      crew: Array.from({ length: 10 }, (_, i) => crew({ id: i + 1, name: `W${i}`, job: "Writer" })),
    };
    expect(mapKeyCrew(raw)).toHaveLength(6);
    expect(mapKeyCrew(raw, 2)).toHaveLength(2);
  });

  it("tolerates a response with no crew array at all", () => {
    expect(mapKeyCrew({ id: 1, cast: [] } as unknown as RawCreditsWithCrew)).toEqual([]);
  });
});

describe("mapCrewMember", () => {
  it("maps snake_case fields and keeps a null photo", () => {
    expect(mapCrewMember(crew({ id: 5, name: "N", job: "Director", profile_path: null }))).toEqual({
      id: 5, name: "N", job: "Director", profilePath: null,
    });
  });
});

describe("getMovieKeyCrew", () => {
  it("hits /movie/:id/credits and returns the key crew", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawMovieFull });
    vi.stubGlobal("fetch", fetchMock);
    const result = await getMovieKeyCrew(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/credits");
    expect(result).toEqual(mapKeyCrew(rawMovieFull));
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/credits.test.ts`
Expected: FAIL — `mapKeyCrew` / `getMovieKeyCrew` / `KEY_CREW_JOBS` are not exported from `@/lib/tmdb/credits`.

- [ ] **Step 4: Implement in `credits.ts`**

Replace the file's import block:
```ts
import { tmdbFetch } from "./client";
import type { RawCastMember, RawCredits } from "./types.raw";
import type { CastMember } from "@/lib/types";
```
with:
```ts
import { tmdbFetch } from "./client";
import type { RawCastMember, RawCredits, RawCreditsWithCrew, RawCrewMember } from "./types.raw";
import { CREATOR_JOB, CREW_GROUPS } from "@/lib/types";
import type { CastMember, CrewMember } from "@/lib/types";
```

Append to the end of the file:
```ts
export const KEY_CREW_LIMIT = 6;

/**
 * The crew jobs worth showing for a movie, most important first. Derived from
 * CREW_GROUPS so this list and the headings KeyCrew renders can never disagree;
 * the series-only CREATOR_JOB is filtered out because /movie/{id}/credits never
 * sends it (a series' creators come from /tv/{id}.created_by instead).
 */
export const KEY_CREW_JOBS: string[] = CREW_GROUPS.flatMap((group) => group.jobs).filter(
  (job) => job !== CREATOR_JOB,
);

export function mapCrewMember(raw: RawCrewMember): CrewMember {
  return {
    id: raw.id,
    name: raw.name,
    job: raw.job,
    profilePath: raw.profile_path,
  };
}

/**
 * The three or four names a viewer actually looks for, out of a crew list that
 * routinely runs to 300 entries. Ranks by KEY_CREW_JOBS, keeps one row per
 * person (a writer credited as both "Writer" and "Screenplay" appears once,
 * under the higher-ranking job — Array.prototype.sort is stable, so within a
 * job TMDB's own billing order survives), then caps the list.
 */
export function mapKeyCrew(raw: RawCreditsWithCrew, limit = KEY_CREW_LIMIT): CrewMember[] {
  const ranked = (raw.crew ?? [])
    .filter((member) => KEY_CREW_JOBS.includes(member.job))
    .sort((a, b) => KEY_CREW_JOBS.indexOf(a.job) - KEY_CREW_JOBS.indexOf(b.job));

  const seen = new Set<number>();
  const unique: CrewMember[] = [];
  for (const member of ranked) {
    if (seen.has(member.id)) continue;
    seen.add(member.id);
    unique.push(mapCrewMember(member));
  }
  return unique.slice(0, limit);
}

export async function getMovieKeyCrew(id: string | number): Promise<CrewMember[]> {
  return mapKeyCrew(await tmdbFetch<RawCreditsWithCrew>(`/movie/${id}/credits`));
}
```

- [ ] **Step 5: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/lib/tmdb/credits.ts src/lib/tmdb/credits.test.ts
git commit -m "feat(tmdb): key crew (director/writers) from movie credits"
```

---

### Task 3: `creators` and `networks` on `TvShowDetails`

**Files:**
- Create: `src/lib/tmdb/__fixtures__/tv-details-1399.json`
- Modify: `src/lib/types/series.ts`, `src/lib/tmdb/series.ts`, `src/lib/tmdb/series.test.ts`, `src/features/series/SeriesFacts.test.tsx`

**Interfaces:**
- Consumes: `CREATOR_JOB`, `CrewMember`, `Network` (`@/lib/types`), `RawTvDetailsWithCredits` (`./types.raw`) — Task 1.
- Produces: `TvShowDetails` gains `creators: CrewMember[]` and `networks: Network[]`. `mapTvShowDetails` now takes `RawTvDetailsWithCredits`. **Sub-project C's `NetworkRow` reads `show.networks`** — this task is the only place that field is produced.

The existing `tv-details-51025.json` fixture carries `networks` (TV3, Viaplay) but its `created_by` is an **empty array** — Paradise Hotel is an unscripted format with no credited creator. A second fixture is therefore needed to test the creators mapping against real data.

- [ ] **Step 1: Verify the existing fixture and record the second one**

```bash
node -e '
const t = require("./src/lib/tmdb/__fixtures__/tv-details-51025.json");
console.log("51025 created_by:", JSON.stringify(t.created_by), "| networks:", t.networks.length);'
```
Expected: `51025 created_by: [] | networks: 2` — confirming the existing fixture can only cover the `networks` mapping and the empty-creators case.

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/tv/1399?api_key=$TMDB_API_KEY&language=en-US" > $F/tv-details-1399.json
grep -l "$TMDB_API_KEY" $F/tv-details-1399.json && echo LEAK || echo "fixture clean"
node -e '
const t = require("./src/lib/tmdb/__fixtures__/tv-details-1399.json");
console.log("name:", t.name);
console.log("created_by:", t.created_by.map((c) => c.id + " " + c.name).join(" | "));
console.log("networks:", t.networks.map((n) => n.id + " " + n.name).join(" | "));'
```
Expected: `fixture clean`; `name: Game of Thrones`; `created_by: 9813 David Benioff | 228068 D. B. Weiss`; `networks: 49 HBO`. Game of Thrones (`1399`) is already one of the harness's fixed ids (its season 1 / episode 1 pages are shot), so this adds no new magic number to the project.

- [ ] **Step 2: Write the failing test**

In `src/lib/tmdb/series.test.ts`, change the fixture/import/const lines. Current:
```ts
import popular from "./__fixtures__/tv-popular.json";
import details from "./__fixtures__/tv-details-51025.json";
...
import type { RawPaginated, RawTvDetails, RawTvSummary } from "@/lib/tmdb/types.raw";
...
const rawDetails = details as RawTvDetails;
```
becomes:
```ts
import popular from "./__fixtures__/tv-popular.json";
import details from "./__fixtures__/tv-details-51025.json";
import gotDetails from "./__fixtures__/tv-details-1399.json";
...
import type { RawPaginated, RawTvDetailsWithCredits, RawTvSummary } from "@/lib/tmdb/types.raw";
...
const rawDetails = details as unknown as RawTvDetailsWithCredits;
const rawGot = gotDetails as unknown as RawTvDetailsWithCredits;
```
(`RawTvDetails` is no longer referenced in this test file; drop it from the type import so lint's unused-import rule stays quiet.)

Add this `describe` block after the existing `describe("mapTvShowDetails", ...)`:
```ts
describe("mapTvShowDetails creators and networks", () => {
  it("maps created_by to CrewMember rows with the synthetic Creator job", () => {
    const show = mapTvShowDetails(rawGot);
    expect(show.creators).toEqual(
      rawGot.created_by.map((c) => ({
        id: c.id, name: c.name, job: CREATOR_JOB, profilePath: c.profile_path,
      })),
    );
    expect(show.creators.map((c) => c.name)).toEqual(["David Benioff", "D. B. Weiss"]);
  });

  it("maps networks to id/name/logoPath", () => {
    const show = mapTvShowDetails(rawGot);
    expect(show.networks).toEqual([{ id: 49, name: "HBO", logoPath: rawGot.networks[0].logo_path }]);
  });

  it("returns an empty creators list for a show TMDB credits to nobody", () => {
    const show = mapTvShowDetails(rawDetails);
    expect(show.creators).toEqual([]);
    expect(show.networks).toHaveLength(rawDetails.networks.length);
  });
});
```
and add `CREATOR_JOB` to the test file's imports:
```ts
import { CREATOR_JOB } from "@/lib/types";
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/series.test.ts`
Expected: FAIL — `Property 'creators' does not exist on type 'TvShowDetails'` at test time (the assertions read `show.creators` / `show.networks`, which the mapper does not produce yet).

- [ ] **Step 4: Extend `TvShowDetails`**

In `src/lib/types/series.ts`, the first line is:
```ts
import { CastMember, MediaSummary, ProductionCompany } from "./common";
```
Add one import line under it:
```ts
import { CastMember, MediaSummary, ProductionCompany } from "./common";
import { CrewMember, Network } from "./crew";
```
and add two fields at the **end** of the existing `TvShowDetails` interface, after `tagline`:
```ts
export interface TvShowDetails extends TvShowSummary {
  originalTitle: string;
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  seasons: Season[];
  numberOfEpisodes: number;
  numberOfSeasons: number;
  tagline: string | null;
  creators: CrewMember[];
  networks: Network[];
}
```

- [ ] **Step 5: Map them in `series.ts`**

Change the import block:
```ts
import { tmdbFetch } from "./client";
import { genreNames, getTvGenreMap, type GenreMap } from "./genres";
import { mapVideo } from "./videos";
import type { RawPaginated, RawTvDetails, RawTvSummary, RawVideoList } from "./types.raw";
import type { Paginated, TvShowDetails, TvShowSummary, Video } from "@/lib/types";
```
to:
```ts
import { tmdbFetch } from "./client";
import { genreNames, getTvGenreMap, type GenreMap } from "./genres";
import { mapVideo } from "./videos";
import type { RawPaginated, RawTvDetailsWithCredits, RawTvSummary, RawVideoList } from "./types.raw";
import { CREATOR_JOB } from "@/lib/types";
import type { Paginated, TvShowDetails, TvShowSummary, Video } from "@/lib/types";
```

Change `mapTvShowDetails`'s parameter type and add the two mapped fields at the end of the returned object, after `tagline`:
```ts
export function mapTvShowDetails(raw: RawTvDetailsWithCredits): TvShowDetails {
  return {
    mediaType: "tv",
    id: raw.id,
    title: raw.name,
    overview: raw.overview,
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.first_air_date ?? "",
    rating: raw.vote_average,
    genres: raw.genres.map((g) => g.name),
    originalTitle: raw.original_name,
    homepage: raw.homepage,
    productionCompanies: raw.production_companies.map((c) => ({
      id: c.id, name: c.name, originCountry: c.origin_country, logoPath: c.logo_path,
    })),
    seasons: raw.seasons.map((s) => ({
      id: s.id, name: s.name, overview: s.overview, seasonNumber: s.season_number,
      episodeCount: s.episode_count, airDate: s.air_date, posterPath: s.poster_path,
    })),
    numberOfEpisodes: raw.number_of_episodes,
    numberOfSeasons: raw.number_of_seasons,
    tagline: raw.tagline,
    // TMDB sends created_by without a `job`; CREATOR_JOB supplies one so a
    // series' creators and a movie's crew share the CrewMember type and the
    // same KeyCrew grouping.
    creators: raw.created_by.map((c) => ({
      id: c.id, name: c.name, job: CREATOR_JOB, profilePath: c.profile_path,
    })),
    networks: raw.networks.map((n) => ({ id: n.id, name: n.name, logoPath: n.logo_path })),
  };
}
```

and widen the fetch generic in `getTvShowDetails`:
```ts
export async function getTvShowDetails(id: string | number): Promise<TvShowDetails> {
  return mapTvShowDetails(await tmdbFetch<RawTvDetailsWithCredits>(`/tv/${id}`));
}
```

- [ ] **Step 5b: Fix the one existing test that builds a `TvShowDetails` literal by hand**

`src/features/series/SeriesFacts.test.tsx` has a `show()` helper whose return type is annotated `TvShowDetails` and whose base object literal lists every field explicitly. Adding two required fields to the interface makes that literal fail `tsc` with "Property 'creators' is missing". Add the two empty arrays to the base object (they are irrelevant to what `SeriesFacts` renders, and `...over` still lets a future test set them):

```tsx
  numberOfSeasons: 2,
  tagline: null,
  creators: [],
  networks: [],
  ...over,
```

(The anchor is the existing `tagline: null,` line immediately before `...over,` in that helper — insert the two new lines between them. Do not change anything else in the file.)

- [ ] **Step 6: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`
`npx tsc --noEmit` is the important one here — widening `mapTvShowDetails`'s parameter makes every caller supply the two new raw arrays, so a missed call site fails the type check rather than silently producing a `TvShowDetails` with `undefined` creators.

```bash
git add src/lib/types/series.ts src/lib/tmdb/series.ts src/lib/tmdb/series.test.ts \
  src/features/series/SeriesFacts.test.tsx src/lib/tmdb/__fixtures__/tv-details-1399.json
git commit -m "feat(tmdb): map series created_by and networks onto TvShowDetails"
```

---

### Task 4: `KeyCrew` and its slot on both detail pages

**Files:**
- Create: `src/features/common/KeyCrew.tsx`, `src/features/common/KeyCrew.test.tsx`
- Modify: `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`

**Interfaces:**
- Consumes: `CrewMember`, `CREW_GROUPS` (`@/lib/types`), `paths.person` (`@/app/paths`), `getMovieKeyCrew` (`@/lib/tmdb/credits`, Task 2), `TvShowDetails.creators` (Task 3).
- Produces: `<KeyCrew crew={CrewMember[]} />` — a server component; renders `null` when no group has members.

This is spec §3.4 **slot 3**: directly after `MovieFacts` / `SeriesFacts`, before `SeasonPicker` (series) and before `CastRow`.

- [ ] **Step 1: Write the failing test**

`src/features/common/KeyCrew.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import KeyCrew from "@/features/common/KeyCrew";
import { CREATOR_JOB } from "@/lib/types";
import type { CrewMember } from "@/lib/types";

const member = (over: Partial<CrewMember>): CrewMember => ({
  id: 1, name: "A Person", job: "Director", profilePath: null, ...over,
});

describe("KeyCrew", () => {
  it("groups a director and writers under their headings, linking each name", () => {
    render(
      <KeyCrew
        crew={[
          member({ id: 1, name: "Destin Daniel Cretton", job: "Director" }),
          member({ id: 2, name: "Erik Sommers", job: "Writer" }),
          member({ id: 3, name: "Chris McKenna", job: "Screenplay" }),
        ]}
      />,
    );
    expect(screen.getByText("Directed by")).toBeInTheDocument();
    expect(screen.getByText("Written by")).toBeInTheDocument();
    expect(screen.queryByText("Created by")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Destin Daniel Cretton" })).toHaveAttribute("href", "/people/1");
    expect(screen.getByRole("link", { name: "Erik Sommers" })).toHaveAttribute("href", "/people/2");
    expect(screen.getByRole("link", { name: "Chris McKenna" })).toHaveAttribute("href", "/people/3");
  });

  it("renders a Created by group for series creators", () => {
    render(<KeyCrew crew={[member({ id: 9813, name: "David Benioff", job: CREATOR_JOB })]} />);
    expect(screen.getByText("Created by")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "David Benioff" })).toHaveAttribute("href", "/people/9813");
    expect(screen.queryByText("Directed by")).not.toBeInTheDocument();
  });

  it("renders nothing for an empty crew list", () => {
    const { container } = render(<KeyCrew crew={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when no crew member matches a known group", () => {
    const { container } = render(<KeyCrew crew={[member({ job: "Producer" })]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/common/KeyCrew.test.tsx`
Expected: FAIL, cannot resolve `@/features/common/KeyCrew`.

- [ ] **Step 3: Implement `KeyCrew.tsx`**

No HeroUI component is used here (this is a plain facts-style row matching `MovieFacts.tsx`'s idiom), so there is no MCP check for this file.

```tsx
import React from "react";
import Link from "next/link";
import { paths } from "@/app/paths";
import { CREW_GROUPS } from "@/lib/types";
import type { CrewMember } from "@/lib/types";

/**
 * "Directed by …", "Written by …", "Created by …" under the facts block.
 * An optional section: it renders nothing rather than an empty heading when
 * the crew list is empty or holds no job CREW_GROUPS knows about.
 */
function KeyCrew({ crew }: { crew: CrewMember[] }) {
  const groups = CREW_GROUPS.map((group) => ({
    label: group.label,
    members: crew.filter((member) => group.jobs.includes(member.job)),
  })).filter((group) => group.members.length > 0);

  if (groups.length === 0) return null;

  return (
    <section className="flex flex-col gap-1">
      {groups.map((group) => (
        <div
          key={group.label}
          className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm"
        >
          <span className="text-white/50">{group.label}</span>
          {group.members.map((member, index) => (
            <span key={`${member.id}-${member.job}`} className="text-white/80">
              <Link
                href={paths.person(member.id)}
                className="underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                {member.name}
              </Link>
              {index < group.members.length - 1 && ","}
            </span>
          ))}
        </div>
      ))}
    </section>
  );
}

export default KeyCrew;
```

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- --run src/features/common/KeyCrew.test.tsx`
Expected: PASS, 4 tests.

- [ ] **Step 5: Mount it on the movie detail page**

In `src/features/movies/MovieDetailsView.tsx`, add two imports next to the existing ones (`KeyCrew` beside the other `features/common` imports, `getMovieKeyCrew` onto the existing credits import line):
```tsx
import KeyCrew from "@/features/common/KeyCrew";
```
```tsx
import { getMovieCast, getMovieKeyCrew } from "@/lib/tmdb/credits";
```

Add a fetching wrapper next to the other `Movie*` section components — put it directly after the existing `MovieCast` function:
```tsx
async function MovieKeyCrew({ id }: { id: string }) {
  const crew = await getMovieKeyCrew(id).catch((e: unknown) => {
    console.warn(`key crew unavailable for movie ${id}`, e);
    return [];
  });
  return <KeyCrew crew={crew} />;
}
```

Insert the section in slot 3. The existing lines are:
```tsx
        <MovieFacts movie={movie} />

        <Suspense fallback={<CastRowSkeleton />}>
          <MovieCast id={id} />
        </Suspense>
```
They become:
```tsx
        <MovieFacts movie={movie} />

        <Suspense fallback={null}>
          <MovieKeyCrew id={id} />
        </Suspense>

        <Suspense fallback={<CastRowSkeleton />}>
          <MovieCast id={id} />
        </Suspense>
```
Insert only — do not reorder or edit any other line in this file. `fallback={null}` matches the other optional sections (`MovieProviders`, `MovieReviews`): a one-line row is not worth a skeleton, and a `null` fallback keeps the page's pre-hydration layout identical to today's.

- [ ] **Step 6: Mount it on the series detail page**

In `src/features/series/SeriesDetailsView.tsx`, add one import:
```tsx
import KeyCrew from "@/features/common/KeyCrew";
```

The existing lines are:
```tsx
        <SeriesFacts show={show} />

        <SeasonPicker seriesId={id} seasons={show.seasons} />
```
They become:
```tsx
        <SeriesFacts show={show} />

        <KeyCrew crew={show.creators} />

        <SeasonPicker seriesId={id} seasons={show.seasons} />
```
No `Suspense` and no `catch` here: `show.creators` comes from the already-awaited **required** `getTvShowDetails` call, so there is no second request to fail and nothing to suspend on. Insert only — do not reorder or edit any other line.

- [ ] **Step 7: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/features/common/KeyCrew.tsx src/features/common/KeyCrew.test.tsx \
  src/features/movies/MovieDetailsView.tsx src/features/series/SeriesDetailsView.tsx
git commit -m "feat(detail): key crew row under the facts block on movies and series"
```

---

### Task 5: `/api/search` Route Handler

**Files:**
- Create: `src/app/api/search/route.ts`, `src/app/api/search/route.test.ts`

**Interfaces:**
- Consumes: `searchMulti` (`@/lib/tmdb/search`), `TmdbError` (`@/lib/tmdb/client`).
- Produces:
  ```ts
  // @/app/api/search/route
  export const MAX_QUERY_LENGTH: number;          // 100
  export async function GET(request: Request): Promise<Response>
  ```

**JSON contract (spec §3.3 and §4) — this is the contract the palette in Task 6 codes against:**

| Case | Status | Body | `Cache-Control` |
|---|---|---|---|
| `q` blank/absent/whitespace | 200 | `{"items":[],"page":1,"totalPages":0,"totalResults":0}` | `public, s-maxage=60` |
| `q` present | 200 | `Paginated<SearchHit>` — `{"items":[…],"page":n,"totalPages":n,"totalResults":n}` exactly as `searchMulti` returns it | `public, s-maxage=60` |
| `searchMulti` threw a `TmdbError` | 502 | `{"error":"upstream"}` | `no-store` |
| `searchMulti` threw anything else | 500 | `{"error":"internal"}` | `no-store` |

`q` is trimmed and truncated to `MAX_QUERY_LENGTH` characters before it reaches TMDB. `page` is clamped to an integer ≥ 1.

**Ruling on a spec gap:** §4 names only the `TmdbError` → 502 mapping. A Route Handler must not leak a stack trace or an unhandled rejection for a non-TMDB failure either, so anything else maps to 500 `{"error":"internal"}` — a distinct code so the two are separable in logs, with the palette treating every non-OK response identically ("Search is unavailable").

- [ ] **Step 1: Write the failing test**

`src/app/api/search/route.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, MAX_QUERY_LENGTH } from "@/app/api/search/route";
import { TmdbError } from "@/lib/tmdb/client";
import { searchMulti } from "@/lib/tmdb/search";
import type { Paginated, SearchHit } from "@/lib/types";

vi.mock("@/lib/tmdb/search", () => ({ searchMulti: vi.fn() }));

const mockSearch = vi.mocked(searchMulti);

const page = (items: SearchHit[] = []): Paginated<SearchHit> => ({
  items, page: 1, totalPages: 1, totalResults: items.length,
});

const movieHit: SearchHit = {
  kind: "movie", mediaType: "movie", id: 603, title: "The Matrix", overview: "",
  posterPath: "/m.jpg", backdropPath: null, releaseDate: "1999-03-30", rating: 8.2, genres: [],
};

const call = (url: string) => GET(new Request(`http://localhost:3000${url}`));

afterEach(() => vi.restoreAllMocks());

describe("GET /api/search", () => {
  it("returns the Paginated<SearchHit> page for a query, cached for 60s", async () => {
    mockSearch.mockResolvedValue(page([movieHit]));
    const response = await call("/api/search?q=matrix");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, s-maxage=60");
    expect(await response.json()).toEqual({
      items: [movieHit], page: 1, totalPages: 1, totalResults: 1,
    });
    expect(mockSearch).toHaveBeenCalledWith("matrix", 1);
  });

  it("passes a clamped integer page through", async () => {
    mockSearch.mockResolvedValue(page());
    await call("/api/search?q=matrix&page=3");
    expect(mockSearch).toHaveBeenCalledWith("matrix", 3);
    await call("/api/search?q=matrix&page=0");
    expect(mockSearch).toHaveBeenLastCalledWith("matrix", 1);
    await call("/api/search?q=matrix&page=banana");
    expect(mockSearch).toHaveBeenLastCalledWith("matrix", 1);
  });

  it("trims and truncates the query at MAX_QUERY_LENGTH", async () => {
    mockSearch.mockResolvedValue(page());
    expect(MAX_QUERY_LENGTH).toBe(100);
    const long = "a".repeat(150);
    await call(`/api/search?q=%20${long}%20`);
    expect(mockSearch).toHaveBeenCalledWith("a".repeat(100), 1);
  });

  it("returns an empty page with HTTP 200 for a blank query without calling TMDB", async () => {
    for (const url of ["/api/search", "/api/search?q=", "/api/search?q=%20%20"]) {
      const response = await call(url);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        items: [], page: 1, totalPages: 0, totalResults: 0,
      });
    }
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it("maps a TmdbError to 502 upstream and does not cache it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockSearch.mockRejectedValue(new TmdbError(500, "https://api.themoviedb.org/3/search/multi"));
    const response = await call("/api/search?q=matrix");
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "upstream" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("maps any other failure to 500 internal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockSearch.mockRejectedValue(new Error("TMBD_BASE_URL is not set"));
    const response = await call("/api/search?q=matrix");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("never echoes the TMDB api key in an error body", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockSearch.mockRejectedValue(new TmdbError(401, "https://api.themoviedb.org/3/search/multi"));
    const body = await (await call("/api/search?q=matrix")).text();
    expect(body).not.toContain("api_key");
    expect(body).not.toContain(process.env.TMDB_API_KEY);
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/app/api/search/route.test.ts`
Expected: FAIL, cannot resolve `@/app/api/search/route`.

- [ ] **Step 3: Implement the route**

`src/app/api/search/route.ts`:
```ts
import { TmdbError } from "@/lib/tmdb/client";
import { searchMulti } from "@/lib/tmdb/search";

/** Longest query forwarded to TMDB. Anything past this is a paste accident or
 * an attempt to make the upstream URL enormous, so it is truncated, not rejected. */
export const MAX_QUERY_LENGTH = 100;

const CACHED = { "Cache-Control": "public, s-maxage=60" };
const UNCACHED = { "Cache-Control": "no-store" };

const EMPTY_PAGE = { items: [], page: 1, totalPages: 0, totalResults: 0 };

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1.
 * Sub-project D replaces this with `parsePage` from `@/lib/params`. */
function parsePage(raw: string | null): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

/**
 * The command palette's data source. Runs `searchMulti` server-side so the
 * TMDB key never reaches the browser, and always answers with JSON: a blank
 * query is an empty page, not an error, and an upstream failure is a status
 * code the palette can render as "Search is unavailable".
 *
 * Uses the web-standard `Response.json` rather than `next/server`'s
 * `NextResponse`: nothing here needs Next's extras (cookies, redirects,
 * rewrites), and the plain Response keeps this handler directly callable from
 * a Vitest jsdom test.
 */
export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH);
  const page = parsePage(searchParams.get("page"));

  if (!query) return Response.json(EMPTY_PAGE, { headers: CACHED });

  try {
    return Response.json(await searchMulti(query, page), { headers: CACHED });
  } catch (error: unknown) {
    if (error instanceof TmdbError) {
      console.warn(`/api/search upstream failure (status ${error.status})`, error);
      return Response.json({ error: "upstream" }, { status: 502, headers: UNCACHED });
    }
    console.error("/api/search failed", error);
    return Response.json({ error: "internal" }, { status: 500, headers: UNCACHED });
  }
}
```
`TmdbError` already strips `api_key` from the URL it reports, so neither the log line nor the error body can carry the key — the last test pins that.

- [ ] **Step 4: Run tests, lint, tsc, build; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit && npm run build`
Expected: the build's route table lists `/api/search` as ƒ (dynamic — it reads `request.url`).

```bash
git add src/app/api/search/route.ts src/app/api/search/route.test.ts
git commit -m "feat(api): /api/search route handler with upstream error mapping"
```

---

### Task 6: Palette rows and the searchable palette body

**Files:**
- Create: `src/features/search/paletteRows.ts`, `src/features/search/paletteRows.test.ts`, `src/features/search/CommandPaletteSearch.tsx`, `src/features/search/CommandPaletteSearch.test.tsx`

**Interfaces:**
- Consumes: `paths.movieDetails`/`seriesDetails`/`person`/`search` (`@/app/paths`), `posterUrl`, `profileUrl` (`@/lib/tmdb/images`), `SearchHit`, `Paginated` (`@/lib/types`), the `/api/search` contract from Task 5, `useQuery` (`@tanstack/react-query`).
- Produces:
  ```ts
  // @/features/search/paletteRows
  export const PALETTE_RESULT_LIMIT: number;      // 8
  export const SEARCH_ALL_ROW_KEY: string;        // "search-all"
  export interface PaletteRow { key: string; href: string; title: string; subtitle: string; kindLabel: string; imageUrl: string | null }
  export function buildPaletteRows(hits: SearchHit[], query: string): PaletteRow[]
  export function moveActiveIndex(current: number, delta: number, length: number): number
  // @/features/search/CommandPaletteSearch  (default export, "use client")
  export const PALETTE_DEBOUNCE_MS: number;       // 250
  export const PALETTE_INPUT_ID: string;          // "command-palette-input"
  <CommandPaletteSearch onClose={() => void} />
  ```

The keyboard **logic** (which row is active, where Enter goes, what the last row is) lives in the pure module so it can be asserted directly; the component owns only the wiring. No HeroUI component appears in either file — the overlay is Task 7.

- [ ] **Step 1: Write the failing test for `paletteRows`**

`src/features/search/paletteRows.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import {
  PALETTE_RESULT_LIMIT, SEARCH_ALL_ROW_KEY, buildPaletteRows, moveActiveIndex,
} from "@/features/search/paletteRows";
import type { SearchHit } from "@/lib/types";

const movieHit = (id: number): SearchHit => ({
  kind: "movie", mediaType: "movie", id, title: "The Matrix", overview: "",
  posterPath: "/m.jpg", backdropPath: null, releaseDate: "1999-03-30", rating: 8.2, genres: [],
});
const tvHit = (id: number): SearchHit => ({
  kind: "tv", mediaType: "tv", id, title: "The Matrix Series", overview: "",
  posterPath: null, backdropPath: null, releaseDate: "2003-01-05", rating: 7, genres: [],
});
const personHit = (id: number): SearchHit => ({
  kind: "person", id, name: "Keanu Reeves", profilePath: "/k.jpg",
  knownForDepartment: "Acting", knownFor: ["The Matrix"],
});

describe("buildPaletteRows", () => {
  it("builds a row per hit with href, year and kind label", () => {
    const rows = buildPaletteRows([movieHit(603), tvHit(1), personHit(6384)], "matrix");
    expect(rows.slice(0, 3)).toEqual([
      {
        key: "movie-603", href: "/movies/603", title: "The Matrix", subtitle: "1999",
        kindLabel: "Movie", imageUrl: "https://image.tmdb.org/t/p/w342/m.jpg",
      },
      {
        key: "tv-1", href: "/series/1", title: "The Matrix Series", subtitle: "2003",
        kindLabel: "Series", imageUrl: null,
      },
      {
        key: "person-6384", href: "/people/6384", title: "Keanu Reeves", subtitle: "Acting",
        kindLabel: "Person", imageUrl: "https://image.tmdb.org/t/p/w185/k.jpg",
      },
    ]);
  });

  it("always ends with a 'Search all results' row pointing at /search", () => {
    const rows = buildPaletteRows([movieHit(603)], "  matrix  ");
    const last = rows[rows.length - 1];
    expect(last.key).toBe(SEARCH_ALL_ROW_KEY);
    expect(last.href).toBe("/search?q=matrix");
    expect(last.title).toBe("Search all results for “matrix”");
  });

  it("keeps the search-all row even when there are no hits", () => {
    const rows = buildPaletteRows([], "zzzz");
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe(SEARCH_ALL_ROW_KEY);
  });

  it("caps hits at PALETTE_RESULT_LIMIT, not counting the search-all row", () => {
    expect(PALETTE_RESULT_LIMIT).toBe(8);
    const hits = Array.from({ length: 20 }, (_, i) => movieHit(i + 1));
    expect(buildPaletteRows(hits, "matrix")).toHaveLength(PALETTE_RESULT_LIMIT + 1);
  });

  it("returns no rows at all for a blank query", () => {
    expect(buildPaletteRows([movieHit(603)], "   ")).toEqual([]);
    expect(buildPaletteRows([], "")).toEqual([]);
  });

  it("leaves the year empty when a hit has no release date", () => {
    const undated = { ...movieHit(603), releaseDate: "" };
    expect(buildPaletteRows([undated], "matrix")[0].subtitle).toBe("");
  });
});

describe("moveActiveIndex", () => {
  it("moves within range", () => {
    expect(moveActiveIndex(0, 1, 3)).toBe(1);
    expect(moveActiveIndex(2, -1, 3)).toBe(1);
  });

  it("wraps in both directions", () => {
    expect(moveActiveIndex(2, 1, 3)).toBe(0);
    expect(moveActiveIndex(0, -1, 3)).toBe(2);
  });

  it("stays at 0 for an empty list", () => {
    expect(moveActiveIndex(0, 1, 0)).toBe(0);
    expect(moveActiveIndex(0, -1, 0)).toBe(0);
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/search/paletteRows.test.ts`
Expected: FAIL, cannot resolve `@/features/search/paletteRows`.

- [ ] **Step 3: Implement `paletteRows.ts`**

```ts
import { paths } from "@/app/paths";
import { posterUrl, profileUrl } from "@/lib/tmdb/images";
import type { SearchHit } from "@/lib/types";

/** Hits shown in the palette, before the trailing "Search all results" row.
 * The full result set lives on /search; the palette is a jump list. */
export const PALETTE_RESULT_LIMIT = 8;

export const SEARCH_ALL_ROW_KEY = "search-all";

export interface PaletteRow {
  key: string;
  href: string;
  title: string;
  /** Release year for media, known-for department for people, "" for the last row. */
  subtitle: string;
  /** "Movie" | "Series" | "Person", or "" for the last row. */
  kindLabel: string;
  imageUrl: string | null;
}

const KIND_LABELS: Record<SearchHit["kind"], string> = {
  movie: "Movie",
  tv: "Series",
  person: "Person",
};

function hitRow(hit: SearchHit): PaletteRow {
  if (hit.kind === "person") {
    return {
      key: `person-${hit.id}`,
      href: paths.person(hit.id),
      title: hit.name,
      subtitle: hit.knownForDepartment ?? "",
      kindLabel: KIND_LABELS.person,
      imageUrl: profileUrl(hit.profilePath, "w185"),
    };
  }
  return {
    key: `${hit.kind}-${hit.id}`,
    href: hit.kind === "movie" ? paths.movieDetails(hit.id) : paths.seriesDetails(hit.id),
    title: hit.title,
    subtitle: hit.releaseDate.slice(0, 4),
    kindLabel: KIND_LABELS[hit.kind],
    imageUrl: posterUrl(hit.posterPath, "w342"),
  };
}

/**
 * Every row the palette renders, in order, as one flat list — the trailing
 * "Search all results" row is a row like any other so arrow keys, Enter and
 * the active-row highlight need no special case for it.
 */
export function buildPaletteRows(hits: SearchHit[], query: string): PaletteRow[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  return [
    ...hits.slice(0, PALETTE_RESULT_LIMIT).map(hitRow),
    {
      key: SEARCH_ALL_ROW_KEY,
      href: paths.search(trimmed),
      title: `Search all results for “${trimmed}”`,
      subtitle: "",
      kindLabel: "",
      imageUrl: null,
    },
  ];
}

/** Next active row index, wrapping at both ends; 0 for an empty list. */
export function moveActiveIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (((current + delta) % length) + length) % length;
}
```

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- --run src/features/search/paletteRows.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Write the failing test for `CommandPaletteSearch`**

`src/features/search/CommandPaletteSearch.test.tsx`:
```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CommandPaletteSearch, { PALETTE_DEBOUNCE_MS } from "@/features/search/CommandPaletteSearch";
import type { SearchHit } from "@/lib/types";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const movieHit: SearchHit = {
  kind: "movie", mediaType: "movie", id: 603, title: "The Matrix", overview: "",
  posterPath: "/m.jpg", backdropPath: null, releaseDate: "1999-03-30", rating: 8.2, genres: [],
};
const personHit: SearchHit = {
  kind: "person", id: 6384, name: "Keanu Reeves", profilePath: null,
  knownForDepartment: "Acting", knownFor: [],
};

function okResponse(items: SearchHit[]) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ items, page: 1, totalPages: 1, totalResults: items.length }),
  };
}

function renderPalette() {
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CommandPaletteSearch onClose={onClose} />
    </QueryClientProvider>,
  );
  const input = screen.getByRole("searchbox", { name: "Search movies, series and people" });
  return { onClose, input };
}

async function typeAndSettle(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
  await act(async () => {
    vi.advanceTimersByTime(PALETTE_DEBOUNCE_MS);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("CommandPaletteSearch", () => {
  it("waits for the debounce and then fires exactly one request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse([movieHit]));
    vi.stubGlobal("fetch", fetchMock);
    const { input } = renderPalette();

    fireEvent.change(input, { target: { value: "mat" } });
    fireEvent.change(input, { target: { value: "matr" } });
    fireEvent.change(input, { target: { value: "matrix" } });
    await act(async () => {
      vi.advanceTimersByTime(PALETTE_DEBOUNCE_MS - 1);
    });
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/search?q=matrix");
  });

  it("never requests anything for a blank query and shows no listbox", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse([]));
    vi.stubGlobal("fetch", fetchMock);
    const { input } = renderPalette();
    await typeAndSettle(input, "   ");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("renders one option per hit plus the 'Search all results' row", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit, personHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));
    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveTextContent("The Matrix");
    expect(options[1]).toHaveTextContent("Keanu Reeves");
    expect(options[2]).toHaveTextContent("Search all results for “matrix”");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
  });

  it("moves the active option with the arrow keys, wrapping at both ends", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit, personHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(screen.getAllByRole("option")[2]).toHaveAttribute("aria-selected", "true");
  });

  it("navigates to the active row on Enter and closes the palette", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit, personHit])));
    const { input, onClose } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/people/6384");
    expect(onClose).toHaveBeenCalled();
  });

  it("Enter on the last row goes to the full search page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));

    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/search?q=matrix");
  });

  it("clicking a row navigates to it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));

    fireEvent.click(screen.getAllByRole("option")[0]);
    expect(push).toHaveBeenCalledWith("/movies/603");
  });

  it("closes on Escape without navigating", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    const { input, onClose } = renderPalette();
    await typeAndSettle(input, "matrix");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows 'Search is unavailable' when /api/search fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({ error: "upstream" }) }));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getByText("Search is unavailable")).toBeInTheDocument());
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 6: Run, expect failure**

Run: `npm test -- --run src/features/search/CommandPaletteSearch.test.tsx`
Expected: FAIL, cannot resolve `@/features/search/CommandPaletteSearch`.

- [ ] **Step 7: Implement `CommandPaletteSearch.tsx`**

```tsx
"use client";
import React, { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  PALETTE_RESULT_LIMIT, buildPaletteRows, moveActiveIndex,
} from "@/features/search/paletteRows";
import type { Paginated, SearchHit } from "@/lib/types";

/** Long enough that a typed word is one request, short enough to feel live. */
export const PALETTE_DEBOUNCE_MS = 250;

/** A repeat of the same query inside a minute reuses the cached page; the
 * Route Handler caches for the same 60s, so the two layers agree. */
const PALETTE_STALE_TIME_MS = 60_000;

/** The navbar SearchBox carries the same accessible name, so the harness
 * addresses this input by id instead. */
export const PALETTE_INPUT_ID = "command-palette-input";

const LISTBOX_ID = "command-palette-listbox";

async function fetchHits(query: string): Promise<SearchHit[]> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  if (!response.ok) throw new Error(`/api/search responded ${response.status}`);
  const page = (await response.json()) as Paginated<SearchHit>;
  return page.items.slice(0, PALETTE_RESULT_LIMIT);
}

/**
 * The palette's body: a text field, a debounced query against /api/search, and
 * a keyboard-driven result list. Deliberately free of any overlay component so
 * the whole keyboard flow is unit-testable; CommandPaletteDialog wraps it.
 */
function CommandPaletteSearch({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(value.trim()), PALETTE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);

  const { data, isError } = useQuery({
    queryKey: ["palette-search", debouncedQuery],
    queryFn: () => fetchHits(debouncedQuery),
    enabled: debouncedQuery.length > 0,
    staleTime: PALETTE_STALE_TIME_MS,
    retry: false,
  });

  const rows = buildPaletteRows(isError ? [] : (data ?? []), debouncedQuery);

  // Send the highlight back to the top whenever the row list itself changes.
  // Adjusting state during render (rather than in an effect) avoids an extra
  // render pass and the set-state-in-effect lint rule, matching SearchBox.tsx.
  const rowsKey = rows.map((row) => row.key).join("|");
  const [syncedRowsKey, setSyncedRowsKey] = useState(rowsKey);
  if (rowsKey !== syncedRowsKey) {
    setSyncedRowsKey(rowsKey);
    setActiveIndex(0);
  }

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => moveActiveIndex(index, 1, rows.length));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => moveActiveIndex(index, -1, rows.length));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[activeIndex];
      if (row) go(row.href);
    }
  };

  const activeRow = rows[activeIndex];

  return (
    <div className="flex w-full flex-col gap-2">
      <input
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        id={PALETTE_INPUT_ID}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Search movies, series and people..."
        aria-label="Search movies, series and people"
        aria-activedescendant={activeRow ? `${LISTBOX_ID}-${activeRow.key}` : undefined}
        className="h-11 w-full rounded-[8px] bg-[#27272a] px-3 text-base text-white outline-none placeholder:text-white/40 focus:ring-1 focus:ring-white/40"
      />

      {isError && (
        <p className="py-8 text-center text-sm text-white/60">Search is unavailable</p>
      )}

      {!isError && rows.length > 0 && (
        <ul
          id={LISTBOX_ID}
          role="listbox"
          aria-label="Search results"
          className="max-h-[60vh] overflow-y-auto"
        >
          {rows.map((row, index) => (
            <li
              key={row.key}
              id={`${LISTBOX_ID}-${row.key}`}
              role="option"
              aria-selected={index === activeIndex}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => go(row.href)}
              className={`flex cursor-pointer items-center gap-3 rounded-[8px] px-2 py-2 ${
                index === activeIndex ? "bg-white/10" : ""
              }`}
            >
              <span className="relative h-12 w-8 shrink-0 overflow-hidden rounded-[4px] bg-[#27272a]">
                {row.imageUrl && (
                  <Image fill alt="" src={row.imageUrl} className="object-cover" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-white/90">{row.title}</span>
              {row.subtitle && <span className="shrink-0 text-xs text-white/50">{row.subtitle}</span>}
              {row.kindLabel && (
                <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-white/50">
                  {row.kindLabel}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default CommandPaletteSearch;
```
The thumbnail's `alt=""` is deliberate: the row's own text already names the title, so a repeated alt would just make a screen reader say it twice.

- [ ] **Step 8: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/features/search/paletteRows.ts src/features/search/paletteRows.test.ts \
  src/features/search/CommandPaletteSearch.tsx src/features/search/CommandPaletteSearch.test.tsx
git commit -m "feat(search): debounced palette results with a keyboard-driven listbox"
```

---

### Task 7: `CommandPalette` — Cmd/Ctrl+K, the `Kbd` trigger, and the Modal shell

**Files:**
- Create: `src/features/search/CommandPaletteDialog.tsx`, `src/features/search/CommandPalette.tsx`, `src/features/search/CommandPalette.test.tsx`
- Modify: `src/components/Navbar.tsx`

**Interfaces:**
- Consumes: `CommandPaletteSearch` (Task 6), HeroUI `Modal` and `Kbd`.
- Produces: `<CommandPaletteDialog isOpen={boolean} onOpenChange={(isOpen: boolean) => void} />` and `<CommandPalette />` (both `"use client"`, default exports).

**HeroUI check — run this before writing either file:** `mcp__heroui-react__get_component_docs(["Modal", "Kbd"])`. The snapshot this plan was written against:
- `Modal.Backdrop` takes `isOpen`, `onOpenChange`, `isDismissable` (default `true`), `isKeyboardDismissDisabled` (default `false`, so Escape closes) and `variant: "opaque" | "blur" | "transparent"`. It can be rendered **without** a `<Modal>` wrapper for a fully controlled overlay — that is exactly what the repo's existing `src/features/auth/AuthModal.tsx` already does.
- `Modal.Container` takes `placement: "auto" | "center" | "top" | "bottom"` and `size: "xs" | "sm" | "md" | "lg" | "cover" | "full"`.
- `Modal.Dialog` takes `aria-label`.
- `Kbd` is compound: `<Kbd variant="light"><Kbd.Abbr keyValue="command" /><Kbd.Content>K</Kbd.Content></Kbd>`; documented `keyValue`s include `command`, `ctrl`, `shift`, `option`, `enter`, `escape`.
If the tool reports a different API, follow the tool and adjust the two files; do not write v3 API from memory.

- [ ] **Step 1: Write `CommandPaletteDialog.tsx`**

This file is the HeroUI overlay and nothing else, so that everything else stays unit-testable (see Global Constraints). It mirrors `AuthModal.tsx` line for line in structure.

```tsx
"use client";
import React from "react";
import { Modal } from "@heroui/react";
import CommandPaletteSearch from "@/features/search/CommandPaletteSearch";

interface CommandPaletteDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

/**
 * The palette's overlay. Kept as a separate file with no logic of its own for
 * the same reason AuthModal is: React Aria overlays are not exercised in
 * jsdom in this repo, so consumers mock this component out and the behavior
 * lives in CommandPaletteSearch (unit-tested) and the Playwright checks.
 */
function CommandPaletteDialog({ isOpen, onOpenChange }: CommandPaletteDialogProps) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} variant="blur">
      <Modal.Container placement="top" size="lg">
        <Modal.Dialog aria-label="Search movies, series and people" className="p-3">
          <CommandPaletteSearch onClose={() => onOpenChange(false)} />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export default CommandPaletteDialog;
```

- [ ] **Step 2: Write the failing test for `CommandPalette`**

`src/features/search/CommandPalette.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import CommandPalette from "@/features/search/CommandPalette";

vi.mock("@/features/search/CommandPaletteDialog", () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-testid="palette-dialog" /> : null),
}));

const trigger = () => screen.getByRole("button", { name: "Open search palette" });

describe("CommandPalette", () => {
  it("starts closed and renders a shortcut trigger", () => {
    render(<CommandPalette />);
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
    expect(trigger()).toHaveAttribute("aria-keyshortcuts", "Meta+K Control+K");
  });

  it("opens on Cmd+K", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("opens on Ctrl+K", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("opens on an uppercase K (Shift held)", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "K", metaKey: true });
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("toggles shut on a second Cmd+K", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
  });

  it("ignores a bare k and other modified keys", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k" });
    fireEvent.keyDown(document, { key: "j", metaKey: true });
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
  });

  it("opens when the trigger is clicked", () => {
    render(<CommandPalette />);
    fireEvent.click(trigger());
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("stops listening after unmount", () => {
    const { unmount } = render(<CommandPalette />);
    unmount();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/features/search/CommandPalette.test.tsx`
Expected: FAIL, cannot resolve `@/features/search/CommandPalette`.

- [ ] **Step 4: Implement `CommandPalette.tsx`**

```tsx
"use client";
import React, { useEffect, useState } from "react";
import { Kbd } from "@heroui/react";
import CommandPaletteDialog from "@/features/search/CommandPaletteDialog";

/**
 * The Ctrl/Cmd+K entry point. Owns nothing but the open flag, the global
 * shortcut and the ⌘K hint button that sits beside the navbar search box;
 * everything the palette actually does lives in CommandPaletteSearch.
 */
function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return;
      if (event.key.toLowerCase() !== "k") return;
      // Firefox focuses its own search bar on Ctrl+K; Chrome's omnibox has its
      // own binding. Claim the combination for the app.
      event.preventDefault();
      setIsOpen((open) => !open);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label="Open search palette"
        aria-keyshortcuts="Meta+K Control+K"
        onClick={() => setIsOpen(true)}
        className="hidden h-10 items-center rounded-[8px] border border-white/15 px-2 text-white/60 transition-colors hover:border-white/30 hover:text-white/90 md:flex"
      >
        <Kbd variant="light">
          <Kbd.Abbr keyValue="command" />
          <Kbd.Content>K</Kbd.Content>
        </Kbd>
      </button>

      <CommandPaletteDialog isOpen={isOpen} onOpenChange={setIsOpen} />
    </>
  );
}

export default CommandPalette;
```
The trigger is `hidden … md:flex` rather than following the search box's `sm:flex`: between 640px and 768px the header already carries the nav links, the search box and the avatar, and a fourth control there overflows. Below `md` the shortcut still works — only the hint is hidden.

Cmd/Ctrl+K **toggles** rather than only opening. The spec says "opened by Ctrl+K / Cmd+K" and is silent on a second press; toggling is what every palette users have met does, and pressing the same key twice to undo an accidental open needs no mouse. Recorded here and in Self-review as a deliberate, tested extension, not an unnoticed deviation.

- [ ] **Step 5: Run, expect pass**

Run: `npm test -- --run src/features/search/CommandPalette.test.tsx`
Expected: PASS, 8 tests.

- [ ] **Step 6: Mount the palette in the Navbar's desktop search slot**

In `src/components/Navbar.tsx`, add one import after the existing `SearchBox` import:
```tsx
import SearchBox from "@/features/search/SearchBox";
import CommandPalette from "@/features/search/CommandPalette";
```

The existing desktop slot is:
```tsx
        <div className="flex h-full flex-1 basis-0 flex-row flex-nowrap items-center justify-end gap-4">
          <div className="hidden sm:flex">
            <SearchBox id="search-desktop" />
          </div>

          <NavbarAuthAvatar />
        </div>
```
It becomes:
```tsx
        <div className="flex h-full flex-1 basis-0 flex-row flex-nowrap items-center justify-end gap-4">
          <div className="hidden items-center gap-2 sm:flex">
            <SearchBox id="search-desktop" />
            <CommandPalette />
          </div>

          <NavbarAuthAvatar />
        </div>
```
Only the one `className` on the inner `div` changes (`hidden sm:flex` → `hidden items-center gap-2 sm:flex`) and one child is added. `<NavbarAuthAvatar />`, the outer `div` and every other line in the file stay byte-identical, so any pixel diff outside this corner of the navbar is a real regression, not this change.

- [ ] **Step 7: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/features/search/CommandPaletteDialog.tsx src/features/search/CommandPalette.tsx \
  src/features/search/CommandPalette.test.tsx src/components/Navbar.tsx
git commit -m "feat(search): Cmd/Ctrl+K command palette mounted in the navbar"
```

---

### Task 8: `/people` popular-people page and the Navbar link

**Files:**
- Create: `src/features/people/PeopleGrid.tsx`, `src/features/people/PeopleGrid.test.tsx`, `src/features/people/PeopleView.tsx`, `src/app/people/page.tsx`, `src/app/people/loading.tsx`, `src/app/people/error.tsx`
- Modify: `src/app/paths.ts`, `src/app/paths.test.ts`, `src/components/Navbar.tsx`

**Interfaces:**
- Consumes: `getPopularPeople` (Task 1), the existing `PersonCard` (`@/features/people/PersonCard`), `Pagination` (`@/components/Pagination`), `Container`, `ListSkeleton`.
- Produces:
  ```ts
  // @/app/paths
  people: (page?: number) => string      // "/people", "/people?page=2"
  // components
  <PeopleGrid people={Paginated<PersonSummary>} />   // server
  <PeopleView page={number} />                        // server, async
  ```

`/people/page.tsx` and the existing `/people/[id]/page.tsx` coexist: the static segment wins for `/people`, the dynamic one still serves `/people/287`.

`PersonCard` **already exists** and is already used by `SearchResults` — spec §3.5's "extract from `SearchResults` if a person card already exists there" is already satisfied on this base branch. Reuse it unmodified.

- [ ] **Step 1: Write the failing `paths` test**

Append one `it` to the existing `describe("paths", …)` in `src/app/paths.test.ts`:
```ts
  it("builds the popular people route with an optional page", () => {
    expect(paths.people()).toBe("/people");
    expect(paths.people(1)).toBe("/people");
    expect(paths.people(4)).toBe("/people?page=4");
  });
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/app/paths.test.ts`
Expected: FAIL — `paths.people is not a function`.

- [ ] **Step 3: Add the builder**

In `src/app/paths.ts`, add one entry at the **end** of the object, after `seriesGenre` (sub-project A edits `movieGenre`/`seriesGenre` and appends `trending`, C appends `keyword`/`network`; keeping every addition at the end of the object makes those three appends addition-vs-addition rather than a reordering conflict):
```ts
  seriesGenre: (genreId: Id, page?: number) =>
    withPage(`/series/genre/${genreId}`, page),
  people: (page?: number) => withPage("/people", page),
};
```

- [ ] **Step 4: Write the failing `PeopleGrid` test**

`src/features/people/PeopleGrid.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import PeopleGrid from "@/features/people/PeopleGrid";
import type { Paginated, PersonSummary } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const person = (id: number, name: string): PersonSummary => ({
  id, name, profilePath: "/p.jpg", knownForDepartment: "Acting", knownFor: ["A Film"],
});

const page = (items: PersonSummary[]): Paginated<PersonSummary> => ({
  items, page: 1, totalPages: 3, totalResults: items.length,
});

describe("PeopleGrid", () => {
  it("renders a PersonCard per person, linking to the person page", () => {
    render(<PeopleGrid people={page([person(287, "Brad Pitt"), person(6384, "Keanu Reeves")])} />);
    expect(screen.getByRole("link", { name: /Brad Pitt/ })).toHaveAttribute("href", "/people/287");
    expect(screen.getByRole("link", { name: /Keanu Reeves/ })).toHaveAttribute("href", "/people/6384");
  });

  it("renders pagination when there are results", () => {
    render(<PeopleGrid people={page([person(287, "Brad Pitt")])} />);
    expect(screen.getByRole("navigation", { name: "pagination navigation" })).toBeInTheDocument();
  });

  it("shows an empty state and no pagination when the page is empty", () => {
    render(<PeopleGrid people={{ items: [], page: 1, totalPages: 0, totalResults: 0 }} />);
    expect(screen.getByText("No people to show right now.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "pagination navigation" })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 5: Run, expect failure**

Run: `npm test -- --run src/features/people/PeopleGrid.test.tsx`
Expected: FAIL, cannot resolve `@/features/people/PeopleGrid`.

- [ ] **Step 6: Implement `PeopleGrid.tsx` and `PeopleView.tsx`**

`src/features/people/PeopleGrid.tsx` (server; the grid classes are the ones `SearchResults.tsx` already uses, so a `PersonCard` looks identical in both places):
```tsx
import React from "react";
import Pagination from "@/components/Pagination";
import PersonCard from "@/features/people/PersonCard";
import type { Paginated, PersonSummary } from "@/lib/types";

function PeopleGrid({ people }: { people: Paginated<PersonSummary> }) {
  if (people.items.length === 0) {
    return <p className="py-16 text-center text-white/60">No people to show right now.</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {people.items.map((person) => (
          <PersonCard key={person.id} person={person} />
        ))}
      </div>
      <Pagination total={people.totalPages} />
    </div>
  );
}

export default PeopleGrid;
```

`src/features/people/PeopleView.tsx` (server):
```tsx
import React from "react";
import Container from "@/components/Container";
import PeopleGrid from "@/features/people/PeopleGrid";
import { getPopularPeople } from "@/lib/tmdb/people";

/**
 * Required data: /person/popular has no 404 case (an unknown page is a 4xx
 * from TMDB, not a missing resource), so this never calls notFound() — any
 * failure reaches app/people/error.tsx.
 */
async function PeopleView({ page }: { page: number }) {
  const people = await getPopularPeople(page);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Popular People</h1>
      <PeopleGrid people={people} />
    </Container>
  );
}

export default PeopleView;
```
The title is a raw `<h1>`, not `<Heading as="h1">`, because `Heading` only implements `as="h2"` (see `CLAUDE.md`).

- [ ] **Step 7: Route files**

`src/app/people/page.tsx`:
```tsx
import PeopleView from "@/features/people/PeopleView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1.
 * Sub-project D replaces this with `parsePage` from `@/lib/params`. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  return <PeopleView page={parsePage(page)} />;
}
```

`src/app/people/loading.tsx`:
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

`src/app/people/error.tsx`:
```tsx
"use client";
import { useEffect } from "react";
import Container from "@/components/Container";

export default function PeopleError({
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
      <p className="text-xl text-white">Could not load popular people right now.</p>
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
This mirrors `src/app/movies/genre/[id]/error.tsx` (the `useEffect` console log plus the `bg-accent` retry button).

- [ ] **Step 8: Add the Navbar "People" link**

In `src/components/Navbar.tsx`'s `NavbarLinks()`, the existing lines are:
```tsx
      <NavbarDropdown title="Movies" menuItems={MOVIE_MENU_ITEMS} />
      <NavbarDropdown title="Tv Shows" menuItems={SERIES_MENU_ITEMS} />

      <li className="box-border list-none text-base whitespace-nowrap">
        <Badge.Anchor>
```
Insert one `<li>` between the Tv Shows dropdown and the Torrent Search li (spec §3.5: "after 'Tv Shows', before 'Torrent Search'"):
```tsx
      <NavbarDropdown title="Movies" menuItems={MOVIE_MENU_ITEMS} />
      <NavbarDropdown title="Tv Shows" menuItems={SERIES_MENU_ITEMS} />

      <li className="box-border list-none text-base whitespace-nowrap">
        <Link className={NAV_LINK_CLASSES} href={paths.people()}>
          People
        </Link>
      </li>

      <li className="box-border list-none text-base whitespace-nowrap">
        <Badge.Anchor>
```
`Link` here is HeroUI's (already imported at the top of the file) and routes through `AriaRouterProvider`, so it navigates client-side like the brand link above it. `NavbarLinks` is rendered by both the desktop bar and the mobile menu, so this one insertion covers both.

- [ ] **Step 9: Run tests, lint, tsc, build, smoke; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit && npm run build`
Expected: the route table gains `/people` and still lists `/people/[id]`.

```bash
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
for p in "/people" "/people?page=2" "/people/287" "/api/search?q=matrix" "/api/search"; do
  printf "%-28s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3100$p")"
done
curl -s "http://localhost:3100/people" | grep -o "Popular People" | head -1
curl -s "http://localhost:3100/api/search?q=matrix" | head -c 120; echo
curl -s -D- -o /dev/null "http://localhost:3100/api/search?q=matrix" | grep -i "cache-control"
curl -s "http://localhost:3100/movies/969681" | grep -o "Directed by" | head -1
grep -rl "$(node -e 'require("dotenv");' 2>/dev/null; echo SKIP)" /dev/null 2>/dev/null
set -a; . ./.env; set +a
grep -rl "$TMDB_API_KEY" .next/static && echo "KEY LEAKED INTO CLIENT BUNDLE" || echo "client bundle clean"
kill $(lsof -ti:3100)
```
Expected: every path 200; the page contains "Popular People"; `/api/search?q=matrix` returns a JSON object starting `{"items":[`; the response carries `Cache-Control: public, s-maxage=60`; the movie page contains "Directed by"; and `client bundle clean` (spec §5 requires that `.next/static` never contains `TMDB_API_KEY`).

```bash
git add src/app/paths.ts src/app/paths.test.ts \
  src/features/people/PeopleGrid.tsx src/features/people/PeopleGrid.test.tsx \
  src/features/people/PeopleView.tsx \
  "src/app/people/page.tsx" "src/app/people/loading.tsx" "src/app/people/error.tsx" \
  src/components/Navbar.tsx
git commit -m "feat(people): /people popular-people grid and navbar link"
```

---

### Task 9: Visual harness — `people` slug, behavior checks 25–28, re-baseline

**Files:**
- Modify: `scripts/visual/shoot.mjs`, `scripts/visual/behavior.mjs`, `scripts/visual/README.md`, `scripts/visual/baseline/*`

**Which baseline slugs change, and why** — read this before deciding anything is "unexpected":

| Slug(s) | Viewports affected | Cause |
|---|---|---|
| **all 16 existing slugs** (`home`, `auth`, `profiles`, `favorites-signed-out`, `movies-popular`, `movies-top_rated`, `series-popular`, `search-matrix`, `movies-969681`, `movies-634649`, `series-51025`, `movies-genre-28`, `series-genre-18`, `people-287`, `series-1399-season-1`, `series-1399-season-1-episode-1`) | 768, 1440 | `Navbar.tsx` is in the root layout. The new "People" li (visible from `sm`) and the ⌘K trigger (visible from `md`) change the top bar on **every** page. 390 is unaffected: the desktop link list is `hidden … sm:flex` and the mobile menu is closed in every screenshot. |
| `movies-969681`, `movies-634649` | 390, 768, 1440 | `KeyCrew` adds a "Directed by … / Written by …" row under `MovieFacts`, shifting everything below it. |
| `series-51025` | 768, 1440 **only** | **Paradise Hotel's `created_by` is empty**, so `KeyCrew` renders `null` there and the series page changes only because of the navbar. The shared brief listed `series-51025` as a KeyCrew re-baseline; that is not what actually happens, and a 390 diff on this slug would be a regression, not the intended change. |
| `people` (new) | all three | New page. |

The precedent for a full re-baseline is `docs/superpowers/plans/2026-09-12-search.md` Task 7, which re-baselined every slug for exactly this reason when `SearchBox` was added to the same navbar.

- [ ] **Step 1: Add the `people` page to `shoot.mjs`**

In the `STATIC_PAGES` array, add one entry after `search-matrix` (the sibling sub-projects append their own entries to this same array; appending rather than reordering keeps the merge to an addition-vs-addition):
```js
const STATIC_PAGES = [
  { slug: 'home', path: '/' },
  { slug: 'movies-popular', path: '/movies?list=popular' },
  { slug: 'movies-top_rated', path: '/movies?list=top_rated' },
  { slug: 'series-popular', path: '/series?list=popular' },
  { slug: 'search-matrix', path: '/search?q=matrix' },
  { slug: 'people', path: '/people' },
  { slug: 'auth', path: '/auth' },
  { slug: 'profiles', path: '/profiles' },
  { slug: 'favorites-signed-out', path: '/favorites' },
];
```

- [ ] **Step 2: Add behavior checks 25–28 to `behavior.mjs`**

Append these four checks immediately before the existing `await browser.close();` line. The file's current last check is `20. favorite heart starts unpressed with the correct aria-label`; numbers 21–24 are reserved for sub-project A, 29–32 for C and 33–37 for D, so these appends land at the same textual spot in all four branches without renumbering.

```js
await test('25. Cmd/Ctrl+K opens the palette and Enter navigates client-side to a result', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__marker = 'alive'; });
  await page.keyboard.press('ControlOrMeta+KeyK');
  const input = page.locator('#command-palette-input');
  await input.waitFor({ state: 'visible', timeout: 5000 });
  await input.fill('matrix');
  await page.waitForSelector('[role="option"]', { timeout: 10000 });
  const optionCount = await page.locator('[role="option"]').count();
  if (optionCount < 2) throw new Error('palette showed ' + optionCount + ' rows, expected hits + the search-all row');
  const lastRow = await page.locator('[role="option"]').last().innerText();
  if (!/Search all results for/.test(lastRow)) throw new Error('last row was not the search-all row: ' + lastRow);
  await input.press('Enter');
  await page.waitForURL((u) => /^\/(movies|series|people)\/\d+$/.test(u.pathname), { timeout: 10000 });
  const marker = await page.evaluate(() => window.__marker);
  if (marker !== 'alive') throw new Error('full page load, marker=' + marker);
  return `palette rows=${optionCount} -> ${new URL(page.url()).pathname} client-side`;
});

await test('26. palette arrow keys move the highlighted row and Escape closes it', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.keyboard.press('ControlOrMeta+KeyK');
  const input = page.locator('#command-palette-input');
  await input.waitFor({ state: 'visible', timeout: 5000 });
  await input.fill('matrix');
  await page.waitForSelector('[role="option"]', { timeout: 10000 });
  const options = page.locator('[role="option"]');
  if (await options.nth(0).getAttribute('aria-selected') !== 'true')
    throw new Error('first row was not selected by default');
  await input.press('ArrowDown');
  await page.waitForTimeout(200);
  if (await options.nth(1).getAttribute('aria-selected') !== 'true')
    throw new Error('ArrowDown did not move the highlight to the second row');
  if (await options.nth(0).getAttribute('aria-selected') !== 'false')
    throw new Error('the first row stayed selected after ArrowDown');
  const urlBefore = page.url();
  await input.press('Escape');
  await page.waitForTimeout(500);
  if (await page.locator('#command-palette-input').count())
    throw new Error('palette still mounted after Escape');
  if (page.url() !== urlBefore) throw new Error('Escape navigated away to ' + page.url());
  return `ArrowDown moved the highlight; Escape closed and stayed on ${page.url()}`;
});

await test('27. navbar People link opens /people and its pagination advances to page=2', D, async (page) => {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__marker = 'alive'; });
  await page.getByRole('link', { name: /^People$/ }).first().click();
  await page.waitForURL('**/people');
  if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('People link did a full page load');
  await page.waitForTimeout(1000);
  const firstBefore = await page.locator('a[href^="/people/"]').first().getAttribute('href');
  const cardCount = await page.locator('a[href^="/people/"]').count();
  if (cardCount < 2) throw new Error('only ' + cardCount + ' person cards on /people');
  await page.getByRole('button', { name: /next page button/i }).click();
  await page.waitForURL((u) => u.search.includes('page=2'), { timeout: 10000 });
  await page.waitForTimeout(1200);
  const firstAfter = await page.locator('a[href^="/people/"]').first().getAttribute('href');
  if (firstBefore === firstAfter) throw new Error('page=2 shows the same first person: ' + firstAfter);
  return `/people cards=${cardCount}, page 1 first=${firstBefore} -> page 2 first=${firstAfter}`;
});

await test('28. KeyCrew "Directed by" on a movie page navigates client-side to the person page', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const label = page.getByText('Directed by', { exact: true });
  if (!(await label.count())) throw new Error('no "Directed by" label on the movie page');
  const director = label.locator('xpath=following-sibling::span[1]').getByRole('link').first();
  const href = await director.getAttribute('href');
  if (!/^\/people\/\d+$/.test(String(href))) throw new Error('director link href was ' + href);
  await page.evaluate(() => { window.__marker = 'alive'; });
  await director.click();
  await page.waitForURL('**' + href, { timeout: 10000 });
  if (await page.evaluate(() => window.__marker) !== 'alive') throw new Error('full page load');
  return `Directed by -> ${href} client-side`;
});
```
`ControlOrMeta` is Playwright's cross-platform modifier (⌘ on macOS, Ctrl elsewhere); the harness pins `playwright@1.63.0` in `scripts/visual/package.json`, which supports it. The palette input is addressed by `#command-palette-input` rather than by role because the navbar `SearchBox` carries the same accessible name.

- [ ] **Step 3: Run the harness against a production build**

```bash
npm run build
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3100
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
node scripts/visual/behavior.mjs http://localhost:3100
node scripts/visual/spa-nav.mjs http://localhost:3100
kill $(lsof -ti:3100)
cat scripts/visual/out/report/report.md
```
(`npm run visual:behavior -- <url>` appends the argument to the end of the chained `behavior.mjs && spa-nav.mjs` command line, so it only reaches `spa-nav.mjs` — against port 3100 run the two scripts directly, as above. This is already documented in the harness README.)

Expected: `people-*` reported as missing from the baseline (new page); the 16 existing slugs FAIL at 768 and 1440; `movies-969681` and `movies-634649` FAIL at 390 as well; `series-51025` **passes** at 390. Behavior: **24/24** — the 20 checks already on the base branch plus these four. (The numbers jump from 20 to 25 in this worktree because 21–24 are reserved for sub-project A and only appear once A merges; that gap is intentional, not a missing check.) `spa-nav.mjs`: 5/5.

- [ ] **Step 4: Inspect the diffs before re-baselining anything**

Open at least these `scripts/visual/out/report/*.diff.png` with the Read tool: `home-1440`, `home-768`, `home-390`, `auth-1440`, `movies-969681-1440`, `movies-969681-390`, `series-51025-390`, `people-287-768`.

Confirm, page by page:
- at 768/1440 the only changed region is the navbar — the "People" entry between "Tv Shows" and "Torrent Search", and the ⌘K pill left of the avatar;
- at 390 `home`, `auth`, `people-287` and `series-51025` come back **clean** (the navbar's changed parts are hidden below `sm`/`md` and the mobile menu is closed in the screenshots);
- `movies-969681-390` and `movies-634649-390` differ only from the new crew row down.

If a 390 diff shows changes on a page other than the two movie detail pages, or a diff at any viewport extends outside the navbar strip and (on movie pages) the crew row, **stop** — that is a regression, not something to re-baseline away.

- [ ] **Step 5: Re-baseline**

Only after Step 4 passes:
```bash
cp scripts/visual/out/candidate/*.png scripts/visual/baseline/
cp scripts/visual/out/candidate/manifest.json scripts/visual/baseline/manifest.json
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
cat scripts/visual/out/report/report.md
```
A whole-directory copy rather than the README's per-slug splice is correct here for the same reason the search sub-project used one: every existing slug changed at at least one viewport and a new slug was added, so there is no unaffected entry whose old manifest row needs preserving.
Expected: 17/17 PASS, "Manifest differences: None".

- [ ] **Step 6: Update the harness README**

Add `/people` to the page list near the top of `scripts/visual/README.md`, update the "16 pages" count in the opening paragraph to 17, extend the behavior-check inventory in the "Running" section with the four new checks, and append to the "Re-baselining" log:
```md
2026-09-12 — Search palette and people: every existing slug's 768 and 1440
baselines were re-baselined because the navbar (root layout) gained a "People"
link and a ⌘K palette trigger; `movies-969681` and `movies-634649` were also
re-baselined at 390 for the new KeyCrew row under MovieFacts. `series-51025`
was NOT re-baselined at 390: TMDB reports an empty `created_by` for Paradise
Hotel, so KeyCrew renders nothing there and a 390 diff on that slug would be a
regression. `people-*` was added as a new baseline. Confirmed via the diff PNGs
that no page changed outside the navbar strip and (on movie pages) the crew row
before re-baselining.
```

- [ ] **Step 7: Commit**

```bash
git add scripts/visual/shoot.mjs scripts/visual/behavior.mjs scripts/visual/README.md scripts/visual/baseline
git commit -m "test(visual): cover /people and the palette; re-baseline for the navbar and KeyCrew"
```

---

### Task 10: Docs

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Edit `CLAUDE.md`** (additive lines only, in the existing sections)

- **Layout → routes list**: add `/people`, `/api/search` to the existing route enumeration, so it reads `…, /people/[id]`, `/people`, `/search`, `/favorites`, `/auth`, `/profiles`, `/api/auth/[...nextauth]`, `/api/search`.
- **Layout → Navbar note**: append one sentence after the existing "The Navbar's `SearchBox` is mounted in two places…" sentence:
  > The Navbar also carries a "People" link (between the Tv Shows dropdown and the disabled Torrent Search entry, rendered in both the desktop bar and the mobile menu by the shared `NavbarLinks`) and, beside the desktop `SearchBox`, a `hidden md:flex` ⌘K button that opens `CommandPalette`.
- **Data flow**: append these three sentences:
  > `/api/search?q=&page=` is the only Route Handler that touches TMDB: it runs `searchMulti` server-side and answers `Paginated<SearchHit>` with `Cache-Control: public, s-maxage=60`; a blank `q` is an empty page with HTTP 200 (not an error, not a 404), `q` is trimmed and truncated at 100 characters, a `TmdbError` becomes 502 `{ error: "upstream" }` and anything else 500 `{ error: "internal" }`, both `no-store`. `CommandPalette` (Ctrl/Cmd+K, or the ⌘K button beside the navbar search box) is the only client-side consumer — it debounces 250 ms, fetches through TanStack `useQuery` with a 60 s `staleTime`, shows at most 8 hits plus a "Search all results" row, and renders "Search is unavailable" for any non-OK response. `KeyCrew` (under `MovieFacts`/`SeriesFacts` on both detail pages) is an optional section: movies fetch it with `getMovieKeyCrew` and catch/`console.warn`/render nothing, while series read the already-fetched `TvShowDetails.creators`, so a show TMDB credits to nobody (e.g. `51025`) renders no crew row at all.
- **Data flow**: append one more sentence for `/people`:
  > `/people` is required data — `getPopularPeople` is its only fetch, `/person/popular` has no 404 case, so the page never calls `notFound()` and any failure reaches `app/people/error.tsx`.
- **Layout → `src/lib/tmdb/` file list**: no new module files; note instead that `credits.ts` now also maps the `crew` array (`getMovieKeyCrew`), `people.ts` also serves `/person/popular` (`getPopularPeople`), and `series.ts` maps `created_by`/`networks`.
- **Layout → feature module list**: unchanged (`search`, `people`, `common` all already exist).

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: /api/search contract, command palette, /people and key crew"
```

---

## Merge notes

Sub-project **B** merges third (D → A → B → C). Shared files this plan touches, and the exact insertion point in each:

- **`src/lib/tmdb/types.raw.ts`** — pure append at end of file, one block headed `// --- B: search palette and people ---` (Task 1, Step 2). No existing line touched. A, C and D append their own blocks; addition-vs-addition.
- **`src/lib/types/index.ts`** — one line added at the end: `export * from "./crew";` (Task 1, Step 3). A adds `./discover` and `./trending`, C `./detail`, D `./recent` — four one-line appends to the same list.
- **`src/lib/types/crew.ts`** — new file, B's single new type file per the shared brief. **`Network` lives here, not in C's `detail.ts`** — spec §3.2 lists `Network` under `detail.ts` and `CrewMember` under `person.ts`, but the shared brief's ownership table (which is what the four parallel branches are cut against) puts both in `lib/types/crew.ts` because B is the sub-project that maps them. C must import `Network` from `@/lib/types` and must not redeclare it; if C's branch does declare its own, the merge agent deletes C's copy and keeps this one.
- **`src/lib/types/series.ts`** — `TvShowDetails` gains `creators: CrewMember[]` and `networks: Network[]` at the end of the interface, plus one import line (Task 3, Step 4). No other sub-project edits this file; C **consumes** `show.networks`.
- **`src/lib/tmdb/search.ts`** — one word added: `mapKnownFor` becomes `export function mapKnownFor` (Task 1, Step 4). No other change, no other sub-project touches this file.
- **`src/lib/tmdb/people.ts` / `credits.ts` / `series.ts`** — B-owned per the shared brief's ownership table; each gains an import-line change and appended exports (Tasks 1–3). `mapTvShowDetails`'s parameter widens from `RawTvDetails` to `RawTvDetailsWithCredits` and `getTvShowDetails`'s fetch generic follows; both are B-owned lines.
- **`src/app/paths.ts`** — one entry, `people: (page?: number) => withPage("/people", page),`, appended at the **end** of the object (Task 8, Step 3). A changes `movieGenre`/`seriesGenre`'s signatures and appends `trending`; C appends `keyword` and `network`. Because all three additions go at the end and B changes no existing entry, B's hunk does not overlap A's signature edits.
- **`src/app/paths.test.ts`** — one `it` appended inside the existing `describe`. A rewrites the genre expectations in the existing `it("builds search and genre routes…")`; B adds a separate `it`, so the two do not collide.
- **`src/features/movies/MovieDetailsView.tsx`** — insert-only (Task 4, Step 5): one import line, one `MovieKeyCrew` wrapper function after the existing `MovieCast` function, and one `<Suspense fallback={null}><MovieKeyCrew id={id} /></Suspense>` block between the existing `<MovieFacts movie={movie} />` line and the existing `<Suspense fallback={<CastRowSkeleton />}>` block. §3.4 slot 3. A replaces the `Similar Movies` `MediaGrid` block (slot 10), C inserts after the Videos block (slot 7) and after the Similar/RelatedTabs block (slot 11), D inserts at the top of the outer div and next to `DetailFavoriteButton` — four disjoint insertion points.
- **`src/features/series/SeriesDetailsView.tsx`** — insert-only (Task 4, Step 6): one import line and `<KeyCrew crew={show.creators} />` between the existing `<SeriesFacts show={show} />` and `<SeasonPicker …>` lines. No `Suspense` here, because the data is already on the awaited `TvShowDetails`.
- **`src/components/Navbar.tsx`** — two separate, non-overlapping edits: (1) Task 7 Step 6 changes the desktop search slot's inner `div` `className` from `"hidden sm:flex"` to `"hidden items-center gap-2 sm:flex"` and adds `<CommandPalette />` after `<SearchBox id="search-desktop" />`; (2) Task 8 Step 8 inserts one "People" `<li>` inside `NavbarLinks()` between the `Tv Shows` `NavbarDropdown` and the Torrent Search `<li>`. Plus two import lines. **A also edits this file** — a "Trending" `<li>` after the brand `<li>`, i.e. *above* B's People li and in a different function region than B's desktop-slot edit; both are single-element insertions and resolve as addition-vs-addition.
- **`scripts/visual/shoot.mjs`** — one entry, `{ slug: 'people', path: '/people' }`, appended to `STATIC_PAGES` after `search-matrix` (Task 9, Step 1).
- **`scripts/visual/behavior.mjs`** — four checks appended immediately before `await browser.close();`, numbered **25–28** per the shared brief's reservation (A 21–24, B 25–28, C 29–32, D 33–37), so all four branches append at the same textual location without renumbering.
- **`scripts/visual/README.md`** — page list, page count, behavior-check inventory, and one appended paragraph in the "Re-baselining" log.
- **`scripts/visual/baseline/*`** — **every** PNG replaced plus three new `people-*.png`; `manifest.json` replaced wholesale (Task 9, Step 5). This is the highest merge-conflict risk in the sub-project: PNGs do not three-way merge, and A, C and D all change pixels too (A the navbar + home row + detail Similar slot, C the detail pages and two new routes, D `MediaCard` markup and the removed root `loading.tsx`). Whoever merges each branch after the first must re-shoot and re-baseline to compose the changes; this cannot be resolved textually. Say so to the merge agent.
- **`CLAUDE.md`** — additive sentences only, inside the existing "Layout" and "Data flow" sections (Task 10).

Files listed in the shared brief for A, C or D that this plan does **not** touch: `lib/tmdb/discover.ts`, `lib/tmdb/trending.ts`, `lib/tmdb/recommendations.ts`, `lib/types/discover.ts`, `lib/types/trending.ts`, `lib/types/detail.ts`, `lib/types/recent.ts`, `MovieFacts.tsx`, `SeriesFacts.tsx`, `PersonHero.tsx`, `EpisodeView.tsx`, `MediaCard.tsx`, `src/app/page.tsx`, `src/app/loading.tsx`, any per-route `loading.tsx` outside `/people`, `generateMetadata`, `sitemap.ts`, `robots.ts`, `src/lib/params.ts`, `Pagination.tsx`.

`/people/page.tsx` and `/api/search/route.ts` each carry a local `parsePage` with the comment "Sub-project D replaces this with `parsePage` from `@/lib/params`" — the merge agent switches both to D's helper after D lands.

---

## Self-review

**Spec coverage.**
- §3.2 `lib/tmdb/people.ts (extend)` → `getPopularPeople(page)` over `/person/popular` ✔ Task 1.
- §3.2 `lib/tmdb/credits.ts (extend)` → `getMovieKeyCrew(id)`, jobs Director/Writer/Screenplay/Story, deduped by person, capped at 6 ✔ Task 2 (`KEY_CREW_JOBS`, `mapKeyCrew`, `KEY_CREW_LIMIT = 6`).
- §3.2 `lib/tmdb/series.ts (extend)` → `created_by` → `creators: CrewMember[]`, `networks` → `networks: Network[]` on `TvShowDetails` ✔ Task 3.
- §3.2 types: `CrewMember { id, name, job, profilePath }` ✔ Task 1 (`lib/types/crew.ts`); `Network { id, name, logoPath }` ✔ Task 1; `PersonSummary` ✔ reused unmodified from the existing `lib/types/search.ts`.
- §3.3 `/api/search?q=&page=` — Route Handler, `searchMulti` server-side, `Paginated<SearchHit>` JSON, `Cache-Control: public, s-maxage=60`, blank `q` → empty page HTTP 200, `q` truncated at 100 ✔ Task 5, each pinned by a test.
- §3.3 `/people?page=` — `paths.people(page?)`, popular grid, `PersonCard`, `Pagination` ✔ Task 8.
- §3.4 slot 3 `KeyCrew` — directly after `MovieFacts`/`SeriesFacts`, before `SeasonPicker`/`CastRow` ✔ Task 4, insert-only in both views.
- §3.5 `CommandPalette` — Ctrl/Cmd+K and a `kbd` hint button inside the desktop `SearchBox` slot ✔ Task 7; HeroUI `Modal` ✔ Task 7 `CommandPaletteDialog`; text field, up to 8 hits with thumb/title/year/kind label, arrows move the active row, Enter `router.push`es, Escape closes ✔ Task 6; 250 ms debounce, `useQuery` keyed by the query, `staleTime` 60 s, disabled for blank input ✔ Task 6; "Search all results for …" row → `paths.search(q)` ✔ Task 6.
- §3.5 `PersonCard` — already extracted on the base branch; reused, not re-created ✔ Task 8 (stated explicitly).
- §3.5 `PeopleView` + `app/people/page.tsx`, no `force-dynamic` ✔ Task 8.
- §3.5 `KeyCrew` labels "Directed by" / "Written by" / "Created by", names link to `paths.person(id)`, optional section ✔ Tasks 1 (`CREW_GROUPS`) and 4.
- §3.5 Navbar "People" after "Tv Shows", before "Torrent Search" ✔ Task 8.
- §4 `/api/search` maps `TmdbError` → `{ error: "upstream" }` 502 and the palette shows "Search is unavailable" ✔ Tasks 5 and 6.
- §5 tests: new mappers against committed fixtures with the leak check ✔ Tasks 1–3; palette keyboard flow with RTL ✔ Task 6; `paths.test.ts` for the new builder ✔ Task 8; behavior harness "palette opens with Cmd+K and navigates on Enter" ✔ check 25; `npm run build` lists the new routes and `.next/static` greps clean of `TMDB_API_KEY` ✔ Task 8 Step 9.
- §5 pixel harness: the new slug for this sub-project is `people` ✔ Task 9 (the other three new slugs, `trending`/`keywords-9715`/`networks-213`, belong to A and C).
- §6 docs: `CLAUDE.md` ✔ Task 10; `scripts/visual/README.md` ✔ Task 9 Step 6.

**Rulings made where the spec, the shared brief, or the repo disagreed** (each is implemented as decided, not left open):
1. **`CrewMember`/`Network` file location.** Spec §3.2 puts `CrewMember` in `lib/types/person.ts` and `Network` in C's `lib/types/detail.ts`; the shared brief's ownership table puts both in a new B-owned `lib/types/crew.ts`. Followed the brief — it is the document the four parallel worktrees are cut against, and B is the sub-project that produces both types. C consumes `Network` from `@/lib/types` and must not redeclare it (Merge notes).
2. **`PersonSummary`.** Spec §3.2 lists it under "person.ts (extend)"; it already exists in `lib/types/search.ts` with exactly the specified fields. Reused unmodified rather than moved — moving it would be a gratuitous cross-branch edit.
3. **Non-`TmdbError` failures in `/api/search`.** §4 specifies only the 502 case. Ruled: anything else → 500 `{ "error": "internal" }`, `no-store`, with the palette treating every non-OK status identically. A handler that rethrows would leak a stack to the client.
4. **`series-51025` re-baseline.** The shared brief expects `series-51025` re-baselined for `KeyCrew`; the fixture check shows TMDB reports `created_by: []` for Paradise Hotel, so `KeyCrew` renders nothing there. Ruled: `series-51025` is re-baselined at 768/1440 for the **navbar** only, and a 390 diff on it is a regression. Task 3 records `tv-details-1399.json` (Game of Thrones, two creators) so the creators mapping is still tested against real data, and Task 9 states the difference in the README log.
5. **Re-baseline blast radius.** The brief asks for `home` to be re-baselined for the navbar change. `Navbar.tsx` lives in the root layout, so **all 16** existing slugs change at 768/1440. Ruled: full re-baseline, with the per-slug table and the 390-must-stay-clean guard in Task 9, following the precedent set by the search sub-project's own navbar change.
6. **Palette testability vs. HeroUI.** §3.5 requires a HeroUI `Modal` and §5 requires a unit-tested keyboard flow; this repo never renders a React Aria overlay in jsdom (`FavoriteButton.test.tsx` mocks `AuthModal` out). Ruled: split into `CommandPaletteDialog` (Modal shell, no logic, mocked in tests) and `CommandPaletteSearch` (all behavior, fully unit-tested), with the assembled overlay covered by Playwright checks 25–26. The spec's component is delivered; the test bar is met honestly.
7. **Cmd/Ctrl+K toggles.** §3.5 says "opened by Ctrl+K / Cmd+K" and is silent on a second press. Ruled: toggle, and tested (Task 7). Recorded in Task 7's prose.
8. **Palette input accessible name.** It matches the navbar `SearchBox`'s, which would make a role-based Playwright locator ambiguous. Ruled: keep the (correct) shared name for screen readers and give the palette input `id="command-palette-input"`, which the harness addresses instead.

**Placeholder scan.** No "TBD", no "add error handling", no "similar to Task N", no test described but not written. Every code block is complete and compiles against the exports defined in earlier tasks. The only conditional instruction is Task 2 Step 1's "if the fixture has been re-recorded and the names differ, update the id/name literals" — a stated verification branch with the exact command that produces the replacement values, not a gap.

**Type consistency.** `CrewMember` is declared once (Task 1) and consumed by `credits.ts` (Task 2), `series.ts` (Task 3) and `KeyCrew` (Task 4) with the same four fields throughout. `CREATOR_JOB` is the single string used by the series mapper (Task 3), the `CREW_GROUPS` "Created by" group (Task 1) and `credits.ts`'s `KEY_CREW_JOBS` exclusion (Task 2) — the creators-vs-movie-crew split can never drift. `CREW_GROUPS` is the one source for both the fetch-side job list and the render-side headings. `PaletteRow` is declared once (Task 6) and used by both `buildPaletteRows` and the component in the same file. The `/api/search` response shape asserted in Task 5's tests (`items`/`page`/`totalPages`/`totalResults`) is exactly the shape `fetchHits` parses in Task 6. `paths.people(page?)` is defined in Task 8 and used by Task 8's Navbar link only. `PALETTE_RESULT_LIMIT` is applied once, in `fetchHits`, and re-asserted by `buildPaletteRows`' own cap so a caller that skips `fetchHits` still cannot overflow the list.

No unresolved spec gap.
