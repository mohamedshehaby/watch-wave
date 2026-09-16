# Discovery Implementation Plan (sub-project A)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give a visitor real ways to *discover* titles: a `/trending` page with type (movies/series/people) and window (today/this week) toggles, a "Trending This Week" row on the home page, a Similar/Recommended tab strip replacing the bare "Similar" grid on both detail pages, and sort/year/rating/language/status filters on the two genre pages.

**Architecture:** Three TMDB modules carry the new data: `lib/tmdb/trending.ts` (`getTrendingMedia`, `getTrendingPeople`), `lib/tmdb/recommendations.ts` (`getMovieRecommendations`, `getTvRecommendations`), and an extended `lib/tmdb/discover.ts` whose `discoverMovies`/`discoverTvShows` now accept the whole `DiscoverQuery` (sort, year, minRating, language, status) plus `genreId`, `keywordId` and `networkId`, translating them into TMDB `/discover` params in one pure exported mapper (`discoverParams`). The URL is the single source of truth for every one of these choices: `src/app/paths.ts` gains `trending({ type?, window?, page? })` and changes `movieGenre`/`seriesGenre` from `(id, page?)` to `(id, query?: DiscoverQuery)`; a new `src/lib/discoverQuery.ts` parses the raw `searchParams` back into a `DiscoverQuery` with a zod `safeParse` per field, dropping invalid values instead of 404ing. Client components (`TrendingToggle`, `DiscoverFilters`, `RelatedTabs`) hold no fetch logic at all — they render HeroUI `Tabs`/`Select` and push a URL built by `paths.*`; every fetch stays in a server component. `src/components/Pagination.tsx` gets a contained fix so it rebuilds the next URL from `URLSearchParams` instead of a string `.replace()` (today it duplicates `page=` whenever `page` is the first query param, which is exactly the shape the filtered genre pages produce).

**Tech Stack:** Next 16 App Router, React 19, TypeScript 5.9 (strict), Tailwind 4, HeroUI v3 (`Tabs`, `Select`, `ListBox`, `Label`), zod 4 (already a dependency — `^4.6.1`), Vitest + RTL, Playwright harness in `scripts/visual/`. **No new npm dependencies.**

**Spec:** `docs/superpowers/specs/2026-09-12-discovery-and-polish-design.md` — §3.2 rows `lib/tmdb/trending.ts`, `lib/tmdb/recommendations.ts`, `lib/tmdb/discover.ts (extend)` and the `discover.ts` / `trending.ts` type blocks plus the sort-mapping paragraph; §3.3 rows `/trending`, `/movies/genre/[id]`, `/series/genre/[id]`; §3.4 slot 10 (`RelatedTabs` replacing the Similar grid); §3.5 **A: Discovery**; §4 (new optional section: home trending row, recommendations; new required data: trending page list); §5 (tests, harness slug `trending`); §6 (docs).

**Shared brief:** `scratchpad/planning/discovery-brief.md`. This is sub-project **A**, one of four worktrees running in parallel off `program/discovery-polish`, merged in the order **D → A → B → C**.

## Global Constraints

- Branch off `program/discovery-polish` (`2214730` or later): `git checkout -b feat/discovery program/discovery-polish`. **Never commit to `main` or to `program/discovery-polish`. Never switch branches mid-plan. Never run `git reset`, `git rebase`, `git commit --amend` or any other history rewrite.**
- Project path contains a space: always quote `"/Users/moshehaby/Projects/Next JS/watch-wave"`.
- Env var names stay exactly `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY`. The `TMBD` misspelling is deliberate; do not "fix" it. `TMDB_API_KEY` must never reach a client bundle.
- TMDB is fetched only in Server Components through `tmdbFetch()` (`src/lib/tmdb/client.ts`, 24 h revalidate, throws `TmdbError{status,url}`). Raw TMDB shapes stay in `src/lib/tmdb/types.raw.ts`; nothing outside `src/lib/tmdb` imports it. Mappers are pure and unit-tested against committed fixtures in `src/lib/tmdb/__fixtures__/`.
- Client components import only from `@/lib/types`, `@/lib/tmdb/images` and `@/app/paths` — never from any other `src/lib/tmdb/*` module.
- Every internal href comes from `src/app/paths.ts`. Every new builder gets an assertion in `src/app/paths.test.ts`.
- **`src/components/Heading.tsx` only implements `as="h2"`.** `as="h1"` and `h3`–`h6` render an empty element and silently drop their children. Page titles use a raw `<h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">` exactly as `GenreGridView.tsx`, `PersonHero.tsx` and `SeasonView.tsx` do. Never write `<Heading as="h1">`.
- **HeroUI v3 only through the MCP.** Every task that writes a HeroUI component must first call `mcp__heroui-react__get_component_docs` for that component and must not write v3 API from memory. The exact code in this plan was written against the docs fetched on 2026-09-12; the API facts it relies on are restated in the task that uses them so a divergence is caught immediately.
- Error contract (spec §4): **required** data maps `TmdbError` 404 → `notFound()` and rethrows every other error to the route's `error.tsx`; **optional** sections `.catch(e => { console.warn(...); return <empty> })` and render nothing when empty, each behind its own `<Suspense>`. In this plan: the `/trending` list is **required**; the home trending row and the Similar/Recommended pair are **optional**; invalid genre filter values are **dropped**, never `notFound()` (an unknown genre *id* still `notFound()`s, unchanged).
- Dark mode only; `--accent` is `#e50914`. Do not touch `src/app/globals.css`.
- Commit after every task with the message given. Trailer on every commit (from the shared brief — if your session's own attribution reminder differs, follow your session's):
  ```
  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Tasks 6, 7, 8 and 9 also run `npm run build`. `npm test` alone starts Vitest in watch mode — always pass `-- --run`. There is no `typecheck` script; use `npx tsc --noEmit`.
- Stage explicit paths only; verify each commit with `git show --stat HEAD`.
- **Parallel execution.** Four worktrees run off the same base. All new logic goes in NEW files. The shared files this plan touches, and only these, get small additive/clearly-delimited edits, each in its own task step:
  - `src/lib/tmdb/types.raw.ts` — one appended block headed `// --- A: discovery ---` (Task 2).
  - `src/lib/types/index.ts` — two `export *` lines appended (Task 1).
  - `src/app/paths.ts` — `movieGenre`/`seriesGenre` signature change + `trending` added at the END of the object (Task 1). B adds `people`, C adds `keyword`/`network` after it; D adds nothing.
  - `src/lib/tmdb/discover.ts` — A owns this file outright (Task 4). C's keyword/network views call `discoverMovies({ keywordId, page })` / `discoverTvShows({ keywordId | networkId, page })`; this plan's signature must accept them.
  - `src/components/Pagination.tsx` — one delimited block replaced (Task 5). No other sub-project touches it.
  - `src/features/media/GenreGridView.tsx`, `src/app/movies/genre/[id]/page.tsx`, `src/app/series/genre/[id]/page.tsx` — A only (Task 6).
  - `src/components/Navbar.tsx` — one `<li>` inserted after the brand `<li>` (Task 7). B inserts its "People" `<li>` after the `Tv Shows` dropdown and a palette trigger in the desktop SearchBox slot.
  - `src/app/page.tsx` — one `<Suspense><TrendingRow /></Suspense>` block as the first child inside `Container` (Task 7). D inserts `<RecentlyViewed />` directly after it.
  - `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx` — the Similar `MediaGrid` Suspense block is **replaced** by the `RelatedSection` block (Task 8), per spec §3.4 slot 10. This is the one place A edits existing lines in a detail view; see **Merge notes**.
  - `scripts/visual/{shoot.mjs,behavior.mjs,README.md,baseline/*}` — additive; A's behavior checks are numbered **21–24** (B 25–28, C 29–32, D 33–37). A's only new slug is `trending` (spec §5).
  - `CLAUDE.md` — one task at the end (Task 10), additive lines inside the existing sections.
- Keep the local `parsePage` helper pattern in this plan's new/edited pages and leave the one-line note `// D replaces this with @/lib/params` next to it. D owns `src/lib/params.ts`; the merge agent switches them.
- Fixed ids (shared across all four plans): movie `969681`, movie `634649`, series `51025`, person `287`, series `1399` s1e1, movie genre `28` (Action), tv genre `18` (Drama).

---

## Rulings on spec ambiguities (decided here, restated in Self-review)

1. **`getTrending` shape.** Spec §3.2 offers "two overloads or two functions". This plan uses **two functions**, `getTrendingMedia(type, window, page?)` and `getTrendingPeople(window, page?)`, so the return type (`Paginated<MediaSummary>` vs `Paginated<PersonSummary>`) is a fact of the signature rather than an overload resolution.
2. **`vote_count.gte` collision.** Spec §3.2 says sort `rating` implies `vote_count.gte=200` *and* that `minRating` implies `vote_count.gte=100`. When both are set only one value can be sent: **the larger wins** (200), because it is the stricter of the two and the one the sort asked for.
3. **`language` → which TMDB param.** The spec names the field but not the query param. It maps to **`with_original_language`**; `language` is already pinned to `en-US` by `tmdbFetch` for response locale and must not be repurposed.
4. **Year range.** Spec §3.2 validates `1900..currentYear+1`; §3.5 says the Select offers "current year down to 1950". Both are kept: the parser accepts 1900+ (a hand-typed URL still works), the Select lists 1950+.
5. **`minRating` range.** Spec §3.2 says `1..9` integer; §3.5 offers only "any, 5+, 6+, 7+, 8+". Both kept, same rationale as (4).
6. **Tab labels.** Spec §3.5 names the tabs "Similar" / "Recommended". When only one side has items the tab strip is dropped, and the remaining grid keeps the wording the page has today (`"Similar Movies"` / `"Similar Tv Shows"`, and their `Recommended …` counterparts) so a headingless grid never appears.
7. **Navbar re-baseline scope.** The task brief names six slugs to re-baseline. Adding a "Trending" `<li>` to the Navbar shifts the desktop link row on **every** page at 768 px and 1440 px (the row is `hidden sm:flex`, so 390 px is unaffected). Task 10 therefore re-baselines the six named slugs for their own section changes **and** the remaining existing slugs at 768/1440 for the Navbar link — the same precedent the navbar SearchBox set (see `scripts/visual/README.md`, "2026-09-12 — Search box in the navbar").
8. **`RelatedTabs` props.** Spec §3.5 describes it as "a client shell around two server-rendered grids passed as `children`/props". Rendering nothing when both sides are empty requires knowing the item counts, so the server side (`RelatedSection`) fetches with `Promise.allSettled` and passes **`MediaSummary[]` arrays as props**; `RelatedTabs` renders the `MediaCard` grid itself. This is the "props" branch of the spec's own choice and is what makes the empty/one-sided fallbacks unit-testable.
9. **`Pagination` does NOT currently preserve query params correctly.** Verified by reading `src/components/Pagination.tsx`: it builds the next URL as `` `?${query}&page=${page}` `` where `query = searchParams.toString().replace(`&page=${searchParams.get("page")}`, "")`. That `.replace()` only matches when `page` is **not** the first query param, so on `/movies/genre/28?page=2` the old `page=2` survives and the push produces `?page=2&page=3` (the reader takes the first occurrence, so paging past 2 is stuck). It also holds the current page in `useState` initialised once, so a filter change that resets `?page=` to 1 leaves the highlighted number stale. Task 6 fixes both.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `src/lib/types/discover.ts` | `DiscoverSort`, `TvStatusFilter`, `DiscoverQuery`, `DISCOVER_LANGUAGES`, labels, `DEFAULT_DISCOVER_QUERY` (client-safe) | 1 |
| `src/lib/types/trending.ts` | `TrendingType`, `TrendingWindow`, `TrendingMediaType`, guards, defaults, labels (client-safe) | 1 |
| `src/lib/types/index.ts` | + 2 `export *` lines | 1 |
| `src/lib/discoverQuery.ts`, `discoverQuery.test.ts` | zod `safeParse`-per-field parser `parseDiscoverQuery` | 1 |
| `src/app/paths.ts`, `src/app/paths.test.ts` | + `trending(...)`; `movieGenre`/`seriesGenre` take a `DiscoverQuery` | 1 |
| `src/features/common/GenreChips.tsx` | caller updated to the new genre-path signature | 1 |
| `src/lib/tmdb/types.raw.ts` | + `// --- A: discovery ---` block (`RawTrendingPerson`) | 2 |
| `src/lib/tmdb/trending.ts`, `trending.test.ts`, 3 fixtures | `getTrendingMedia`, `getTrendingPeople`, `mapTrendingPerson` | 2 |
| `src/lib/tmdb/recommendations.ts`, `recommendations.test.ts`, 2 fixtures | `getMovieRecommendations`, `getTvRecommendations` | 3 |
| `src/lib/tmdb/discover.ts`, `discover.test.ts`, 1 fixture | `discoverParams` + filtered `discoverMovies`/`discoverTvShows` | 4 |
| `src/components/Pagination.tsx`, `Pagination.test.tsx` | query-preserving, URL-derived page | 5 |
| `src/features/media/DiscoverFilters.tsx`, `DiscoverFilters.test.tsx` | HeroUI `Select` filter row + `nextDiscoverHref` | 6 |
| `src/features/media/GenreGridView.tsx`, both genre `page.tsx` | filters wired through `parseDiscoverQuery` | 6 |
| `src/features/media/TrendingToggle.tsx`, `TrendingToggle.test.tsx` | two HeroUI `Tabs` strips, URL-driven | 7 |
| `src/features/media/TrendingView.tsx`, `TrendingRow.tsx` | `/trending` body; home "Trending This Week" row | 7 |
| `src/app/trending/{page,loading,error}.tsx` | the route | 7 |
| `src/components/Navbar.tsx`, `src/app/page.tsx` | Trending link; home row insertion | 7 |
| `src/features/media/RelatedTabs.tsx`, `RelatedTabs.test.tsx`, `RelatedSection.tsx` | Similar/Recommended tabs + server fetch | 8 |
| `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx` | Similar grid → `RelatedSection` | 8 |
| `scripts/visual/{shoot.mjs,behavior.mjs,README.md,baseline/*}` | + slug `trending`, checks 21–24, re-baselines | 9 |
| `CLAUDE.md` | routes, modules, data-flow notes | 10 |

---

### Task 1: URL contract — `DiscoverQuery`/trending types, zod parser, `paths`

**Files:**
- Create: `src/lib/types/discover.ts`, `src/lib/types/trending.ts`, `src/lib/discoverQuery.ts`, `src/lib/discoverQuery.test.ts`
- Modify: `src/lib/types/index.ts` (2 appended lines), `src/app/paths.ts`, `src/app/paths.test.ts`, `src/features/common/GenreChips.tsx` (1 line)

**Interfaces:**
- Consumes: `MediaType` (`@/lib/types/common`, existing), `z` (`zod`, existing dependency).
- Produces:
  ```ts
  // @/lib/types (via ./discover)
  export type DiscoverSort = "popularity" | "rating" | "newest";
  export type TvStatusFilter = "returning" | "ended";
  export interface DiscoverQuery { page?: number; sort?: DiscoverSort; year?: number; minRating?: number; language?: string; status?: TvStatusFilter }
  export const DISCOVER_SORTS: readonly DiscoverSort[];
  export const DISCOVER_SORT_LABELS: Record<DiscoverSort, string>;
  export const TV_STATUS_FILTERS: readonly TvStatusFilter[];
  export const TV_STATUS_LABELS: Record<TvStatusFilter, string>;
  export const DISCOVER_LANGUAGES: readonly { code: string; label: string }[];
  export const DISCOVER_MIN_RATINGS: readonly number[];
  export const DISCOVER_YEAR_FLOOR: number;   // 1950, the Select's oldest option
  export const DISCOVER_YEAR_MIN: number;     // 1900, the parser's floor
  export const DEFAULT_DISCOVER_QUERY: Required<Pick<DiscoverQuery, "page" | "sort">>;

  // @/lib/types (via ./trending)
  export type TrendingType = "movie" | "tv" | "person";
  export type TrendingWindow = "day" | "week";
  export type TrendingMediaType = Exclude<TrendingType, "person">;
  export const TRENDING_TYPES: readonly TrendingType[];
  export const TRENDING_WINDOWS: readonly TrendingWindow[];
  export const TRENDING_TYPE_LABELS: Record<TrendingType, string>;
  export const TRENDING_WINDOW_LABELS: Record<TrendingWindow, string>;
  export const DEFAULT_TRENDING_TYPE: TrendingType;
  export const DEFAULT_TRENDING_WINDOW: TrendingWindow;
  export function isTrendingType(value: string | undefined): value is TrendingType;
  export function isTrendingWindow(value: string | undefined): value is TrendingWindow;

  // @/lib/discoverQuery
  export function parseDiscoverQuery(raw: Record<string, string | string[] | undefined>, mediaType: MediaType): DiscoverQuery;

  // @/app/paths
  paths.trending(query?: { type?: TrendingType; window?: TrendingWindow; page?: number }): string
  paths.movieGenre(genreId: string | number, query?: DiscoverQuery): string
  paths.seriesGenre(genreId: string | number, query?: DiscoverQuery): string
  ```

- [ ] **Step 1: Write the failing tests**

Create `src/lib/discoverQuery.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { parseDiscoverQuery } from "@/lib/discoverQuery";

const CURRENT_YEAR = new Date().getFullYear();

describe("parseDiscoverQuery", () => {
  it("defaults page to 1 and sort to popularity when nothing is given", () => {
    expect(parseDiscoverQuery({}, "movie")).toEqual({ page: 1, sort: "popularity" });
  });

  it("reads every valid field", () => {
    expect(
      parseDiscoverQuery(
        { page: "3", sort: "newest", year: "1999", rating: "7", lang: "ja" },
        "movie",
      ),
    ).toEqual({ page: 3, sort: "newest", year: 1999, minRating: 7, language: "ja" });
  });

  it("drops invalid values instead of throwing, keeping the defaults", () => {
    expect(
      parseDiscoverQuery(
        { page: "0", sort: "alphabetical", year: "1234", rating: "12", lang: "qq" },
        "movie",
      ),
    ).toEqual({ page: 1, sort: "popularity" });
  });

  it("drops a year past next year and a non-numeric year", () => {
    expect(parseDiscoverQuery({ year: String(CURRENT_YEAR + 5) }, "movie").year).toBeUndefined();
    expect(parseDiscoverQuery({ year: "abc" }, "movie").year).toBeUndefined();
    expect(parseDiscoverQuery({ year: String(CURRENT_YEAR + 1) }, "movie").year).toBe(
      CURRENT_YEAR + 1,
    );
  });

  it("accepts status for tv only", () => {
    expect(parseDiscoverQuery({ status: "ended" }, "tv").status).toBe("ended");
    expect(parseDiscoverQuery({ status: "ended" }, "movie").status).toBeUndefined();
    expect(parseDiscoverQuery({ status: "cancelled" }, "tv").status).toBeUndefined();
  });

  it("takes the first value when Next hands it a repeated param", () => {
    expect(parseDiscoverQuery({ sort: ["rating", "newest"] }, "movie").sort).toBe("rating");
  });

  it("clamps page to TMDB's 500-page ceiling by dropping anything above it", () => {
    expect(parseDiscoverQuery({ page: "501" }, "movie").page).toBe(1);
    expect(parseDiscoverQuery({ page: "500" }, "movie").page).toBe(500);
  });
});
```

Append to `src/app/paths.test.ts` — **replace** the three genre assertions inside the existing `"builds search and genre routes with encoding and optional page"` test (lines 26–28 today) with the new signature, and add a new test after it:
```ts
    expect(paths.movieGenre(28)).toBe("/movies/genre/28");
    expect(paths.movieGenre(28, { page: 2 })).toBe("/movies/genre/28?page=2");
    expect(paths.seriesGenre(18)).toBe("/series/genre/18");
  });

  it("builds genre routes with discover filters in a fixed key order", () => {
    expect(
      paths.movieGenre(28, { sort: "newest", year: 1999, minRating: 7, language: "ja", page: 2 }),
    ).toBe("/movies/genre/28?sort=newest&year=1999&rating=7&lang=ja&page=2");
    expect(paths.seriesGenre(18, { sort: "rating", status: "ended" })).toBe(
      "/series/genre/18?sort=rating&status=ended",
    );
    // The default sort and page 1 are omitted so a reset produces a clean URL.
    expect(paths.movieGenre(28, { sort: "popularity", page: 1 })).toBe("/movies/genre/28");
  });

  it("builds the trending route", () => {
    expect(paths.trending()).toBe("/trending");
    expect(paths.trending({ type: "movie", window: "week" })).toBe(
      "/trending?type=movie&window=week",
    );
    expect(paths.trending({ type: "person" })).toBe("/trending?type=person");
    expect(paths.trending({ window: "week", page: 3 })).toBe("/trending?window=week&page=3");
    expect(paths.trending({ page: 1 })).toBe("/trending");
  });
```

- [ ] **Step 2: Run the tests, expect failure**

Run: `npm test -- --run src/lib/discoverQuery.test.ts src/app/paths.test.ts`
Expected: FAIL — `src/lib/discoverQuery.ts` cannot be resolved, and `paths.trending` does not exist.

- [ ] **Step 3: Create `src/lib/types/discover.ts`**

```ts
/**
 * Client-safe discover filter vocabulary. Both the server parser
 * (`@/lib/discoverQuery`), the URL builders (`@/app/paths`) and the client
 * filter row (`features/media/DiscoverFilters`) read these, so they must not
 * pull in anything from `src/lib/tmdb/*`.
 */
export type DiscoverSort = "popularity" | "rating" | "newest";
export type TvStatusFilter = "returning" | "ended";

export interface DiscoverQuery {
  page?: number;
  sort?: DiscoverSort;
  /** Release / first-air year. */
  year?: number;
  /** Integer 1..9; implies a minimum vote count in the TMDB mapper. */
  minRating?: number;
  /** ISO 639-1 code from DISCOVER_LANGUAGES. */
  language?: string;
  /** Series only. */
  status?: TvStatusFilter;
}

export const DISCOVER_SORTS: readonly DiscoverSort[] = ["popularity", "rating", "newest"];

export const DISCOVER_SORT_LABELS: Record<DiscoverSort, string> = {
  popularity: "Most popular",
  rating: "Highest rated",
  newest: "Newest first",
};

export const TV_STATUS_FILTERS: readonly TvStatusFilter[] = ["returning", "ended"];

export const TV_STATUS_LABELS: Record<TvStatusFilter, string> = {
  returning: "Returning",
  ended: "Ended",
};

/** The languages offered in the filter row, in TMDB catalogue-size order. */
export const DISCOVER_LANGUAGES: readonly { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "hi", label: "Hindi" },
  { code: "ar", label: "Arabic" },
  { code: "pt", label: "Portuguese" },
  { code: "zh", label: "Chinese" },
];

/** The "5+ / 6+ / 7+ / 8+" options the Select offers. */
export const DISCOVER_MIN_RATINGS: readonly number[] = [5, 6, 7, 8];

/** Oldest year the Select offers (spec §3.5). */
export const DISCOVER_YEAR_FLOOR = 1950;
/** Oldest year the parser accepts from a hand-typed URL (spec §3.2). */
export const DISCOVER_YEAR_MIN = 1900;

export const DEFAULT_DISCOVER_QUERY: Required<Pick<DiscoverQuery, "page" | "sort">> = {
  page: 1,
  sort: "popularity",
};
```

- [ ] **Step 4: Create `src/lib/types/trending.ts`**

```ts
/** Client-safe trending vocabulary: the toggle, the route and the TMDB
 * module all agree on these strings, and they are the literal path segments
 * `/trending/{type}/{window}` expects. */
export type TrendingType = "movie" | "tv" | "person";
export type TrendingWindow = "day" | "week";
/** The two types that map to MediaSummary rather than PersonSummary. */
export type TrendingMediaType = Exclude<TrendingType, "person">;

export const TRENDING_TYPES: readonly TrendingType[] = ["movie", "tv", "person"];
export const TRENDING_WINDOWS: readonly TrendingWindow[] = ["day", "week"];

export const TRENDING_TYPE_LABELS: Record<TrendingType, string> = {
  movie: "Movies",
  tv: "Series",
  person: "People",
};

export const TRENDING_WINDOW_LABELS: Record<TrendingWindow, string> = {
  day: "Today",
  week: "This week",
};

export const DEFAULT_TRENDING_TYPE: TrendingType = "movie";
export const DEFAULT_TRENDING_WINDOW: TrendingWindow = "day";

export function isTrendingType(value: string | undefined): value is TrendingType {
  return TRENDING_TYPES.includes(value as TrendingType);
}

export function isTrendingWindow(value: string | undefined): value is TrendingWindow {
  return TRENDING_WINDOWS.includes(value as TrendingWindow);
}
```

- [ ] **Step 5: Append the two barrel lines to `src/lib/types/index.ts`**

The file is six `export *` lines today. Append after the existing `export * from "./search";`:
```ts
export * from "./discover";
export * from "./trending";
```

- [ ] **Step 6: Create `src/lib/discoverQuery.ts`**

```ts
import { z } from "zod";
import {
  DEFAULT_DISCOVER_QUERY,
  DISCOVER_LANGUAGES,
  DISCOVER_YEAR_MIN,
  type DiscoverQuery,
  type MediaType,
} from "@/lib/types";

/** TMDB refuses /discover pages above 500. */
const MAX_PAGE = 500;

const pageSchema = z.coerce.number().int().min(1).max(MAX_PAGE);
const sortSchema = z.enum(["popularity", "rating", "newest"]);
const minRatingSchema = z.coerce.number().int().min(1).max(9);
const statusSchema = z.enum(["returning", "ended"]);
const languageSchema = z
  .string()
  .refine((code) => DISCOVER_LANGUAGES.some((l) => l.code === code));

/** Built per call because "current year + 1" is not a constant. */
function yearSchema() {
  return z.coerce.number().int().min(DISCOVER_YEAR_MIN).max(new Date().getFullYear() + 1);
}

/** Next hands a repeated query param as an array; take the first value. */
function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Turns a route's raw `searchParams` into a DiscoverQuery. Every field is
 * validated on its own with `safeParse`, so one bad value never invalidates
 * the rest and never reaches `notFound()` — spec §3.3: "Invalid filter values
 * are dropped server-side, never notFound()". `status` is a series-only
 * filter and is ignored for movies.
 */
export function parseDiscoverQuery(
  raw: Record<string, string | string[] | undefined>,
  mediaType: MediaType,
): DiscoverQuery {
  const page = pageSchema.safeParse(first(raw.page));
  const sort = sortSchema.safeParse(first(raw.sort));

  const query: DiscoverQuery = {
    page: page.success ? page.data : DEFAULT_DISCOVER_QUERY.page,
    sort: sort.success ? sort.data : DEFAULT_DISCOVER_QUERY.sort,
  };

  const year = yearSchema().safeParse(first(raw.year));
  if (year.success) query.year = year.data;

  const minRating = minRatingSchema.safeParse(first(raw.rating));
  if (minRating.success) query.minRating = minRating.data;

  const language = languageSchema.safeParse(first(raw.lang));
  if (language.success) query.language = language.data;

  if (mediaType === "tv") {
    const status = statusSchema.safeParse(first(raw.status));
    if (status.success) query.status = status.data;
  }

  return query;
}
```

- [ ] **Step 7: Rewrite the genre builders and add `trending` in `src/app/paths.ts`**

Replace the two existing `movieGenre`/`seriesGenre` entries (the last two properties of the object) and add `trending` after them. The rest of the file is untouched; add the import at the top, directly under the existing `type Id = string | number;` line's neighbours:
```ts
import {
  DEFAULT_DISCOVER_QUERY,
  type DiscoverQuery,
  type TrendingType,
  type TrendingWindow,
} from "@/lib/types";

type Id = string | number;

const withPage = (base: string, page?: number) =>
  page && page > 1 ? `${base}${base.includes("?") ? "&" : "?"}page=${page}` : base;

/**
 * Serialises a DiscoverQuery in a fixed key order (sort, year, rating, lang,
 * status, page) so hrefs are stable and testable. The default sort and page 1
 * are omitted, which is what makes the filter row's "Reset" produce the bare
 * `/movies/genre/28`.
 */
const discoverQuery = (query?: DiscoverQuery) => {
  const params = new URLSearchParams();
  if (query?.sort && query.sort !== DEFAULT_DISCOVER_QUERY.sort) params.set("sort", query.sort);
  if (query?.year) params.set("year", String(query.year));
  if (query?.minRating) params.set("rating", String(query.minRating));
  if (query?.language) params.set("lang", query.language);
  if (query?.status) params.set("status", query.status);
  if (query?.page && query.page > 1) params.set("page", String(query.page));
  return params.toString();
};

const withQuery = (base: string, search: string) => (search ? `${base}?${search}` : base);
```
and, inside the `paths` object, in place of the old genre builders:
```ts
  movieGenre: (genreId: Id, query?: DiscoverQuery) =>
    withQuery(`/movies/genre/${genreId}`, discoverQuery(query)),
  seriesGenre: (genreId: Id, query?: DiscoverQuery) =>
    withQuery(`/series/genre/${genreId}`, discoverQuery(query)),
  trending: (query?: { type?: TrendingType; window?: TrendingWindow; page?: number }) => {
    const params = new URLSearchParams();
    if (query?.type) params.set("type", query.type);
    if (query?.window) params.set("window", query.window);
    if (query?.page && query.page > 1) params.set("page", String(query.page));
    return withQuery("/trending", params.toString());
  },
```
`withPage` stays — `paths.search` still uses it.

- [ ] **Step 8: Update the only non-test caller of the genre builders**

`grep -rn "movieGenre\|seriesGenre" src` reports exactly two non-test sites, both on one line of `src/features/common/GenreChips.tsx` (line 25), and both call with no second argument, so they type-check unchanged under the new signature. Confirm with the grep and change nothing:
```bash
grep -rn "paths.movieGenre\|paths.seriesGenre" src
```
Expected: `src/features/common/GenreChips.tsx:25` and the assertions in `src/app/paths.test.ts`. If the grep shows any other call site passing a bare number as the second argument, change it to `{ page: n }` now.

- [ ] **Step 9: Run the tests, expect pass**

Run: `npm test -- --run src/lib/discoverQuery.test.ts src/app/paths.test.ts src/features/common/GenreChips.test.tsx`
Expected: PASS.

- [ ] **Step 10: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
git add src/lib/types/discover.ts src/lib/types/trending.ts src/lib/types/index.ts \
        src/lib/discoverQuery.ts src/lib/discoverQuery.test.ts \
        src/app/paths.ts src/app/paths.test.ts
git commit -m "feat(discovery): discover/trending types, zod filter parser and URL builders"
git show --stat HEAD
```

---

### Task 2: `lib/tmdb/trending.ts`

**Files:**
- Create: `src/lib/tmdb/trending.ts`, `src/lib/tmdb/trending.test.ts`, `src/lib/tmdb/__fixtures__/trending-movie-week.json`, `src/lib/tmdb/__fixtures__/trending-tv-day.json`, `src/lib/tmdb/__fixtures__/trending-person-day.json`
- Modify: `src/lib/tmdb/types.raw.ts` (appended block)

**Interfaces:**
- Consumes: `tmdbFetch` (`./client`), `getMovieGenreMap`/`getTvGenreMap` (`./genres`), `toPage` (`./movies` and `./series`, both already exported), `KNOWN_FOR_LIMIT` (`./search`, already exported), `RawKnownFor`/`RawMovieSummary`/`RawTvSummary`/`RawPaginated` (`./types.raw`), `MediaSummary`/`PersonSummary`/`Paginated`/`TrendingMediaType`/`TrendingWindow` (`@/lib/types`).
- Produces:
  ```ts
  // @/lib/tmdb/trending
  export function mapTrendingPerson(raw: RawTrendingPerson): PersonSummary
  export async function getTrendingMedia(type: TrendingMediaType, window: TrendingWindow, page?: number): Promise<Paginated<MediaSummary>>
  export async function getTrendingPeople(window: TrendingWindow, page?: number): Promise<Paginated<PersonSummary>>
  // @/lib/tmdb/types.raw
  export interface RawTrendingPerson { id: number; name: string; profile_path?: string | null; known_for_department?: string | null; known_for?: RawKnownFor[] }
  ```

**Why `toPage` is reused:** `/trending/movie/{window}` and `/trending/tv/{window}` return the same item shape as `/movie/popular` and `/tv/popular` plus a `media_type` field that this app does not need — `RawMovieSummary`/`RawTvSummary` already describe them, and `movies.ts`/`series.ts` already export a `toPage` that maps a raw page with a genre map. A second copy of that mapping would drift.

- [ ] **Step 1: Record the fixtures**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/trending/movie/week?api_key=$TMDB_API_KEY&language=en-US&page=1" > $F/trending-movie-week.json
curl -s "$TMBD_BASE_URL/trending/tv/day?api_key=$TMDB_API_KEY&language=en-US&page=1" > $F/trending-tv-day.json
curl -s "$TMBD_BASE_URL/trending/person/day?api_key=$TMDB_API_KEY&language=en-US&page=1" > $F/trending-person-day.json
grep -l "$TMDB_API_KEY" $F/trending-movie-week.json $F/trending-tv-day.json $F/trending-person-day.json && echo LEAK || echo "fixtures clean"
node -e '
const m=require("./src/lib/tmdb/__fixtures__/trending-movie-week.json");
const t=require("./src/lib/tmdb/__fixtures__/trending-tv-day.json");
const p=require("./src/lib/tmdb/__fixtures__/trending-person-day.json");
console.log("movie:",m.results.length,"tv:",t.results.length,"person:",p.results.length);
console.log("person[0] has known_for:", Array.isArray(p.results[0].known_for));'
```
Expected: `fixtures clean`, all three counts greater than 0, and `person[0] has known_for: true`. If `LEAK` prints, delete the file and re-record — a fixture must never contain the API key.

- [ ] **Step 2: Write the failing test**

Create `src/lib/tmdb/trending.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import genresMovie from "./__fixtures__/genres-movie.json";
import genresTv from "./__fixtures__/genres-tv.json";
import trendingMovieWeek from "./__fixtures__/trending-movie-week.json";
import trendingPersonDay from "./__fixtures__/trending-person-day.json";
import trendingTvDay from "./__fixtures__/trending-tv-day.json";
import { getTrendingMedia, getTrendingPeople, mapTrendingPerson } from "@/lib/tmdb/trending";
import type {
  RawMovieSummary,
  RawPaginated,
  RawTrendingPerson,
  RawTvSummary,
} from "@/lib/tmdb/types.raw";

const rawMovies = trendingMovieWeek as RawPaginated<RawMovieSummary>;
const rawTv = trendingTvDay as RawPaginated<RawTvSummary>;
const rawPeople = trendingPersonDay as RawPaginated<RawTrendingPerson>;

afterEach(() => vi.unstubAllGlobals());

function stubSequence(bodies: unknown[]) {
  const fn = vi.fn();
  for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapTrendingPerson", () => {
  it("maps a PersonSummary and caps known-for titles at three", () => {
    const person = mapTrendingPerson({
      id: 6384,
      name: "Keanu Reeves",
      profile_path: "/p.jpg",
      known_for_department: "Acting",
      known_for: [
        { media_type: "movie", title: "The Matrix" },
        { media_type: "tv", name: "Swedish Dicks" },
        { media_type: "movie", title: "John Wick" },
        { media_type: "movie", title: "Speed" },
      ],
    });
    expect(person).toEqual({
      id: 6384,
      name: "Keanu Reeves",
      profilePath: "/p.jpg",
      knownForDepartment: "Acting",
      knownFor: ["The Matrix", "Swedish Dicks", "John Wick"],
    });
  });

  it("defaults the optional fields TMDB may omit", () => {
    expect(mapTrendingPerson({ id: 1, name: "Nobody" })).toEqual({
      id: 1,
      name: "Nobody",
      profilePath: null,
      knownForDepartment: null,
      knownFor: [],
    });
  });
});

describe("getTrendingMedia", () => {
  it("fetches /trending/movie/week and maps a Paginated<MediaSummary>", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    const page = await getTrendingMedia("movie", "week");
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/trending/movie/week") && u.includes("page=1"))).toBe(true);
    expect(page.items).toHaveLength(rawMovies.results.length);
    expect(page.items[0].mediaType).toBe("movie");
    expect(page.totalPages).toBe(rawMovies.total_pages);
  });

  it("fetches /trending/tv/{window} for series and forwards the page", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    const page = await getTrendingMedia("tv", "day", 2);
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/trending/tv/day") && u.includes("page=2"))).toBe(true);
    expect(page.items[0].mediaType).toBe("tv");
  });
});

describe("getTrendingPeople", () => {
  it("fetches /trending/person/{window} with no genre map and maps PersonSummary items", async () => {
    const fetchMock = stubSequence([rawPeople]);
    const page = await getTrendingPeople("day");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/trending/person/day");
    expect(page.items).toHaveLength(rawPeople.results.length);
    expect(page.items[0].name).toBe(rawPeople.results[0].name);
    expect(page.items[0].knownFor.length).toBeLessThanOrEqual(3);
    expect(page.totalResults).toBe(rawPeople.total_results);
  });
});
```
`.some()` rather than a fixed call index is used deliberately, matching `movies.test.ts` and `discover.test.ts`: `getMovieGenreMap`/`getTvGenreMap` are wrapped in React's `cache()`, so a later call in the same file may resolve the genre map without hitting the stubbed `fetch` again.

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/trending.test.ts`
Expected: FAIL — `@/lib/tmdb/trending` cannot be resolved.

- [ ] **Step 4: Append the raw type to `src/lib/tmdb/types.raw.ts`**

Append at the very end of the file (after the existing `RawSearchMultiResult` interface, which closes the `// --- search ---` block):
```ts

// --- A: discovery ---

/**
 * One entry of /trending/person/{window}.results. Same person fields
 * /search/multi returns, minus the media/person union — trending person
 * pages only ever contain people, so the fields are typed as optional only
 * where TMDB genuinely omits them.
 */
export interface RawTrendingPerson {
  id: number;
  name: string;
  profile_path?: string | null;
  known_for_department?: string | null;
  known_for?: RawKnownFor[];
}
```

- [ ] **Step 5: Create `src/lib/tmdb/trending.ts`**

```ts
import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap } from "./genres";
import { toPage as toMoviePage } from "./movies";
import { KNOWN_FOR_LIMIT } from "./search";
import { toPage as toTvPage } from "./series";
import type {
  RawMovieSummary,
  RawPaginated,
  RawTrendingPerson,
  RawTvSummary,
} from "./types.raw";
import type {
  MediaSummary,
  Paginated,
  PersonSummary,
  TrendingMediaType,
  TrendingWindow,
} from "@/lib/types";

/** The known-for title list is rebuilt here rather than imported from
 * `search.ts`: only the LIMIT is shared vocabulary, and /trending/person's
 * entries are a narrower shape than /search/multi's union. */
function knownForTitles(raw: RawTrendingPerson["known_for"]): string[] {
  return (raw ?? [])
    .map((k) => (k.media_type === "movie" ? k.title : k.name))
    .filter((t): t is string => Boolean(t))
    .slice(0, KNOWN_FOR_LIMIT);
}

export function mapTrendingPerson(raw: RawTrendingPerson): PersonSummary {
  return {
    id: raw.id,
    name: raw.name,
    profilePath: raw.profile_path ?? null,
    knownForDepartment: raw.known_for_department ?? null,
    knownFor: knownForTitles(raw.known_for),
  };
}

/** /trending/{movie,tv}/{day,week}. Returns the shared MediaSummary shape so a
 * single grid can render either kind. */
export async function getTrendingMedia(
  type: TrendingMediaType,
  window: TrendingWindow,
  page = 1,
): Promise<Paginated<MediaSummary>> {
  if (type === "movie") {
    const [genres, raw] = await Promise.all([
      getMovieGenreMap(),
      tmdbFetch<RawPaginated<RawMovieSummary>>(`/trending/movie/${window}`, { page }),
    ]);
    return toMoviePage(raw, genres);
  }

  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>(`/trending/tv/${window}`, { page }),
  ]);
  return toTvPage(raw, genres);
}

/** /trending/person/{day,week}. No genre map is needed: a person carries no
 * genre_ids. */
export async function getTrendingPeople(
  window: TrendingWindow,
  page = 1,
): Promise<Paginated<PersonSummary>> {
  const raw = await tmdbFetch<RawPaginated<RawTrendingPerson>>(
    `/trending/person/${window}`,
    { page },
  );
  return {
    items: raw.results.map(mapTrendingPerson),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}
```

- [ ] **Step 6: Run, expect pass**

Run: `npm test -- --run src/lib/tmdb/trending.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 7: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
git add src/lib/tmdb/trending.ts src/lib/tmdb/trending.test.ts src/lib/tmdb/types.raw.ts \
        src/lib/tmdb/__fixtures__/trending-movie-week.json \
        src/lib/tmdb/__fixtures__/trending-tv-day.json \
        src/lib/tmdb/__fixtures__/trending-person-day.json
git commit -m "feat(discovery): add lib/tmdb/trending with media and people windows"
git show --stat HEAD
```

---

### Task 3: `lib/tmdb/recommendations.ts`

**Files:**
- Create: `src/lib/tmdb/recommendations.ts`, `src/lib/tmdb/recommendations.test.ts`, `src/lib/tmdb/__fixtures__/movie-recommendations-969681.json`, `src/lib/tmdb/__fixtures__/tv-recommendations-51025.json`

**Interfaces:**
- Consumes: `tmdbFetch` (`./client`), `getMovieGenreMap`/`getTvGenreMap` (`./genres`), `toPage` (`./movies`, `./series`), `RawMovieSummary`/`RawTvSummary`/`RawPaginated` (`./types.raw`).
- Produces:
  ```ts
  // @/lib/tmdb/recommendations
  export async function getMovieRecommendations(id: string | number, page?: number): Promise<Paginated<MovieSummary>>
  export async function getTvRecommendations(id: string | number, page?: number): Promise<Paginated<TvShowSummary>>
  ```

**Why no new raw type:** `/movie/{id}/recommendations` and `/tv/{id}/recommendations` return exactly the paginated summary shape `getSimilarMovies`/`getSimilarTvShows` already consume.

- [ ] **Step 1: Record the fixtures**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/movie/969681/recommendations?api_key=$TMDB_API_KEY&language=en-US&page=1" > $F/movie-recommendations-969681.json
curl -s "$TMBD_BASE_URL/tv/51025/recommendations?api_key=$TMDB_API_KEY&language=en-US&page=1" > $F/tv-recommendations-51025.json
grep -l "$TMDB_API_KEY" $F/movie-recommendations-969681.json $F/tv-recommendations-51025.json && echo LEAK || echo "fixtures clean"
node -e '
const m=require("./src/lib/tmdb/__fixtures__/movie-recommendations-969681.json");
const t=require("./src/lib/tmdb/__fixtures__/tv-recommendations-51025.json");
console.log("movie recs:", m.results.length, "| tv recs:", t.results.length);'
```
Expected: `fixtures clean`, and the movie count greater than 0. **The tv count may legitimately be 0** — TMDB has no recommendations for 51025 (Paradise Hotel). That is fine and is exactly the "one side is empty" case Task 8's fallback covers; do not swap the id to make the number bigger. Record what TMDB returns and note the count in the commit message.

- [ ] **Step 2: Write the failing test**

Create `src/lib/tmdb/recommendations.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import genresMovie from "./__fixtures__/genres-movie.json";
import genresTv from "./__fixtures__/genres-tv.json";
import movieRecs from "./__fixtures__/movie-recommendations-969681.json";
import tvRecs from "./__fixtures__/tv-recommendations-51025.json";
import { getMovieRecommendations, getTvRecommendations } from "@/lib/tmdb/recommendations";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "@/lib/tmdb/types.raw";

const rawMovies = movieRecs as RawPaginated<RawMovieSummary>;
const rawTv = tvRecs as RawPaginated<RawTvSummary>;

afterEach(() => vi.unstubAllGlobals());

function stubSequence(bodies: unknown[]) {
  const fn = vi.fn();
  for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("getMovieRecommendations", () => {
  it("fetches /movie/{id}/recommendations and maps a Paginated<MovieSummary>", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    const page = await getMovieRecommendations(969681);
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/movie/969681/recommendations"))).toBe(true);
    expect(calls.some((u) => u.includes("page=1"))).toBe(true);
    expect(page.items).toHaveLength(rawMovies.results.length);
    expect(page.totalPages).toBe(rawMovies.total_pages);
    if (page.items.length > 0) expect(page.items[0].mediaType).toBe("movie");
  });

  it("forwards an explicit page number", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    await getMovieRecommendations("969681", 4);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("page=4"))).toBe(true);
  });
});

describe("getTvRecommendations", () => {
  it("fetches /tv/{id}/recommendations and maps a Paginated<TvShowSummary>", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    const page = await getTvRecommendations(51025);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/tv/51025/recommendations"))).toBe(
      true,
    );
    expect(page.items).toHaveLength(rawTv.results.length);
    if (page.items.length > 0) expect(page.items[0].mediaType).toBe("tv");
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/recommendations.test.ts`
Expected: FAIL — `@/lib/tmdb/recommendations` cannot be resolved.

- [ ] **Step 4: Create `src/lib/tmdb/recommendations.ts`**

```ts
import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap } from "./genres";
import { toPage as toMoviePage } from "./movies";
import { toPage as toTvPage } from "./series";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "./types.raw";
import type { MovieSummary, Paginated, TvShowSummary } from "@/lib/types";

/**
 * TMDB's "recommendations" is a different (collaborative-filtering) list from
 * "similar" (metadata overlap), which is why a detail page can usefully show
 * both. Either can legitimately come back empty.
 */
export async function getMovieRecommendations(
  id: string | number,
  page = 1,
): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>(`/movie/${id}/recommendations`, { page }),
  ]);
  return toMoviePage(raw, genres);
}

export async function getTvRecommendations(
  id: string | number,
  page = 1,
): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>(`/tv/${id}/recommendations`, { page }),
  ]);
  return toTvPage(raw, genres);
}
```

- [ ] **Step 5: Run, expect pass**

Run: `npm test -- --run src/lib/tmdb/recommendations.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
git add src/lib/tmdb/recommendations.ts src/lib/tmdb/recommendations.test.ts \
        src/lib/tmdb/__fixtures__/movie-recommendations-969681.json \
        src/lib/tmdb/__fixtures__/tv-recommendations-51025.json
git commit -m "feat(discovery): add lib/tmdb/recommendations for movies and series"
git show --stat HEAD
```

---

### Task 4: `lib/tmdb/discover.ts` — filters, keywords, networks

**Files:**
- Modify: `src/lib/tmdb/discover.ts`, `src/lib/tmdb/discover.test.ts`
- Create: `src/lib/tmdb/__fixtures__/discover-tv-18-filtered.json`

**Interfaces:**
- Consumes: `DiscoverQuery`, `DEFAULT_DISCOVER_QUERY`, `MediaType` (`@/lib/types`, Task 1).
- Produces:
  ```ts
  // @/lib/tmdb/discover
  export interface DiscoverMovieParams extends DiscoverQuery { genreId?: number; keywordId?: number }
  export interface DiscoverTvParams extends DiscoverQuery { genreId?: number; keywordId?: number; networkId?: number }
  export function discoverParams(query: DiscoverQuery, mediaType: MediaType): Record<string, string | number | undefined>
  export async function discoverMovies(params?: DiscoverMovieParams): Promise<Paginated<MovieSummary>>
  export async function discoverTvShows(params?: DiscoverTvParams): Promise<Paginated<TvShowSummary>>
  ```
  **Sub-project C depends on this exact signature** (`discoverMovies({ keywordId, page })`, `discoverTvShows({ keywordId | networkId, page })`); do not rename `keywordId`/`networkId`.

- [ ] **Step 1: Record the filtered fixture**

This one fixture exists to prove TMDB accepts the whole filter set together and still returns results; the mapping itself is covered by the two `discover-*-{28,18}.json` fixtures already in the repo.
```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/discover/tv?api_key=$TMDB_API_KEY&language=en-US&include_adult=false&page=1&sort_by=vote_average.desc&vote_count.gte=200&with_genres=18&vote_average.gte=7&with_original_language=en&with_status=3" > $F/discover-tv-18-filtered.json
grep -l "$TMDB_API_KEY" $F/discover-tv-18-filtered.json && echo LEAK || echo "fixtures clean"
node -e '
const t=require("./src/lib/tmdb/__fixtures__/discover-tv-18-filtered.json");
if (t.status_message) { console.error("TMDB REJECTED THE QUERY:", t.status_message); process.exit(1); }
console.log("filtered tv results:", t.results.length, "of", t.total_results);'
```
Expected: `fixtures clean` and a result count greater than 0. A `status_message` in the body means one of the param names is wrong — fix the param name before continuing, do not commit the fixture.

- [ ] **Step 2: Write the failing test**

**Replace** the whole body of `src/lib/tmdb/discover.test.ts` with this (the four existing assertions about `with_genres`, `sort_by=popularity.desc`, `include_adult=false` and `page` are preserved verbatim inside the first two tests, so the pre-existing behaviour stays covered):
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import discoverMovie28 from "./__fixtures__/discover-movie-28.json";
import discoverTv18 from "./__fixtures__/discover-tv-18.json";
import discoverTv18Filtered from "./__fixtures__/discover-tv-18-filtered.json";
import genresMovie from "./__fixtures__/genres-movie.json";
import genresTv from "./__fixtures__/genres-tv.json";
import { discoverMovies, discoverParams, discoverTvShows } from "@/lib/tmdb/discover";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "@/lib/tmdb/types.raw";

const rawMovies = discoverMovie28 as RawPaginated<RawMovieSummary>;
const rawTv = discoverTv18 as RawPaginated<RawTvSummary>;
const rawTvFiltered = discoverTv18Filtered as RawPaginated<RawTvSummary>;
const TODAY = new Date().toISOString().slice(0, 10);

afterEach(() => vi.unstubAllGlobals());

function stubSequence(bodies: unknown[]) {
  const fn = vi.fn();
  for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("discoverParams", () => {
  it("defaults to popularity with no adult titles and page 1", () => {
    expect(discoverParams({}, "movie")).toEqual({
      include_adult: "false",
      page: 1,
      sort_by: "popularity.desc",
    });
  });

  it("maps sort=rating to vote_average.desc with a 200 vote floor", () => {
    expect(discoverParams({ sort: "rating" }, "movie")).toMatchObject({
      sort_by: "vote_average.desc",
      "vote_count.gte": 200,
    });
  });

  it("maps sort=newest to the per-media date field, capped at today", () => {
    expect(discoverParams({ sort: "newest" }, "movie")).toMatchObject({
      sort_by: "primary_release_date.desc",
      "primary_release_date.lte": TODAY,
    });
    expect(discoverParams({ sort: "newest" }, "tv")).toMatchObject({
      sort_by: "first_air_date.desc",
      "first_air_date.lte": TODAY,
    });
  });

  it("maps year to the per-media year field", () => {
    expect(discoverParams({ year: 1999 }, "movie")).toMatchObject({ primary_release_year: 1999 });
    expect(discoverParams({ year: 1999 }, "tv")).toMatchObject({ first_air_date_year: 1999 });
  });

  it("maps minRating to vote_average.gte plus a 100 vote floor", () => {
    expect(discoverParams({ minRating: 7 }, "movie")).toMatchObject({
      "vote_average.gte": 7,
      "vote_count.gte": 100,
    });
  });

  it("keeps the larger vote floor when sort=rating and minRating are combined", () => {
    expect(discoverParams({ sort: "rating", minRating: 7 }, "movie")["vote_count.gte"]).toBe(200);
  });

  it("maps language to with_original_language", () => {
    expect(discoverParams({ language: "ja" }, "movie")).toMatchObject({
      with_original_language: "ja",
    });
  });

  it("maps status to with_status for tv only", () => {
    expect(discoverParams({ status: "returning" }, "tv")).toMatchObject({ with_status: 0 });
    expect(discoverParams({ status: "ended" }, "tv")).toMatchObject({ with_status: 3 });
    expect(discoverParams({ status: "ended" }, "movie").with_status).toBeUndefined();
  });
});

describe("discoverMovies", () => {
  it("fetches /discover/movie with the genre, sort and adult filters and maps a Paginated<MovieSummary>", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    const page = await discoverMovies({ genreId: 28 });
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/discover/movie") && u.includes("with_genres=28"))).toBe(
      true,
    );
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

  it("sends with_keywords when a keywordId is given and omits with_genres", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    await discoverMovies({ keywordId: 9715 });
    const url = fetchMock.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/movie"))!;
    expect(url).toContain("with_keywords=9715");
    expect(url).not.toContain("with_genres");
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

  it("sends every filter together, as recorded in the filtered fixture", async () => {
    const fetchMock = stubSequence([genresTv, rawTvFiltered]);
    const page = await discoverTvShows({
      genreId: 18,
      sort: "rating",
      minRating: 7,
      language: "en",
      status: "ended",
    });
    const url = fetchMock.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/tv"))!;
    for (const part of [
      "with_genres=18",
      "sort_by=vote_average.desc",
      "vote_count.gte=200",
      "vote_average.gte=7",
      "with_original_language=en",
      "with_status=3",
    ]) {
      expect(decodeURIComponent(url)).toContain(part);
    }
    expect(page.items).toHaveLength(rawTvFiltered.results.length);
  });

  it("sends with_network when a networkId is given", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    await discoverTvShows({ networkId: 213 });
    const url = fetchMock.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/tv"))!;
    expect(url).toContain("with_networks=213");
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/discover.test.ts`
Expected: FAIL — `discoverParams` is not exported and the filter params are not sent.

- [ ] **Step 4: Rewrite `src/lib/tmdb/discover.ts`**

```ts
import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap } from "./genres";
import { toPage as toMoviePage } from "./movies";
import { toPage as toTvPage } from "./series";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "./types.raw";
import {
  DEFAULT_DISCOVER_QUERY,
  type DiscoverQuery,
  type MediaType,
  type MovieSummary,
  type Paginated,
  type TvShowSummary,
} from "@/lib/types";

export interface DiscoverMovieParams extends DiscoverQuery {
  genreId?: number;
  keywordId?: number;
}

export interface DiscoverTvParams extends DiscoverQuery {
  genreId?: number;
  keywordId?: number;
  networkId?: number;
}

/** Vote floor sort=rating imposes so a single 10/10 vote cannot top the list. */
const RATING_SORT_VOTE_FLOOR = 200;
/** Vote floor a minRating filter imposes, for the same reason. */
const MIN_RATING_VOTE_FLOOR = 100;

/** TMDB with_status codes: 0 = Returning Series, 3 = Ended. */
const TV_STATUS_CODES = { returning: 0, ended: 3 } as const;

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Pure DiscoverQuery -> TMDB /discover params mapper (spec §3.2).
 *
 * `sort=rating` and `minRating` both want a `vote_count.gte`; only one value
 * can be sent, so the larger (stricter) one wins.
 */
export function discoverParams(
  query: DiscoverQuery,
  mediaType: MediaType,
): Record<string, string | number | undefined> {
  const isMovie = mediaType === "movie";
  const sort = query.sort ?? DEFAULT_DISCOVER_QUERY.sort;
  const params: Record<string, string | number | undefined> = {
    include_adult: "false",
    page: query.page ?? DEFAULT_DISCOVER_QUERY.page,
  };
  let voteCountFloor: number | undefined;

  if (sort === "rating") {
    params.sort_by = "vote_average.desc";
    voteCountFloor = RATING_SORT_VOTE_FLOOR;
  } else if (sort === "newest") {
    params.sort_by = isMovie ? "primary_release_date.desc" : "first_air_date.desc";
    params[isMovie ? "primary_release_date.lte" : "first_air_date.lte"] = today();
  } else {
    params.sort_by = "popularity.desc";
  }

  if (query.year) params[isMovie ? "primary_release_year" : "first_air_date_year"] = query.year;

  if (query.minRating) {
    params["vote_average.gte"] = query.minRating;
    voteCountFloor = Math.max(voteCountFloor ?? 0, MIN_RATING_VOTE_FLOOR);
  }

  if (query.language) params.with_original_language = query.language;

  if (!isMovie && query.status) params.with_status = TV_STATUS_CODES[query.status];

  if (voteCountFloor !== undefined) params["vote_count.gte"] = voteCountFloor;

  return params;
}

export async function discoverMovies(
  params: DiscoverMovieParams = {},
): Promise<Paginated<MovieSummary>> {
  const { genreId, keywordId, ...query } = params;
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>("/discover/movie", {
      ...discoverParams(query, "movie"),
      with_genres: genreId,
      with_keywords: keywordId,
    }),
  ]);
  return toMoviePage(raw, genres);
}

export async function discoverTvShows(
  params: DiscoverTvParams = {},
): Promise<Paginated<TvShowSummary>> {
  const { genreId, keywordId, networkId, ...query } = params;
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>("/discover/tv", {
      ...discoverParams(query, "tv"),
      with_genres: genreId,
      with_keywords: keywordId,
      with_networks: networkId,
    }),
  ]);
  return toTvPage(raw, genres);
}
```
`tmdbFetch` already drops `undefined` params (`if (value !== undefined)` in `buildUrl`), so an omitted `genreId`/`keywordId`/`networkId` never reaches the URL.

- [ ] **Step 5: Run, expect pass**

Run: `npm test -- --run src/lib/tmdb/discover.test.ts`
Expected: PASS (13 tests).

- [ ] **Step 6: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
git add src/lib/tmdb/discover.ts src/lib/tmdb/discover.test.ts \
        src/lib/tmdb/__fixtures__/discover-tv-18-filtered.json
git commit -m "feat(discovery): extend discover with sort/year/rating/language/status, keywords and networks"
git show --stat HEAD
```

---

### Task 5: `Pagination` preserves every other query param

**Files:**
- Modify: `src/components/Pagination.tsx`
- Create: `src/components/Pagination.test.tsx`

**Interfaces:**
- Consumes: `useRouter`, `useSearchParams` (`next/navigation`), HeroUI `Pagination`.
- Produces: no API change — `Pagination` still takes only `{ total: number }`. Its rendered markup, class names and `aria-label`s are byte-identical, so no pixel baseline changes because of this task.

**What is wrong today (verified by reading the file):** the next URL is built as `` `?${query}&page=${page}` `` with
`query = searchParams.toString().replace(`&page=${searchParams.get("page")}`, "")`. The `.replace()` looks for `&page=…`, so it only strips the old value when `page` is **not** the first query param. On `/movies/genre/28?page=2` the string is `page=2`, nothing is stripped, and the push produces `?page=2&page=3` — `URLSearchParams.get("page")` reads the first occurrence, so the page never advances past 2. Separately, the current page lives in `useState(…)` initialised once, so a filter change that rewrites `?page=` to 1 leaves the wrong number highlighted. Task 6's filter row makes both cases everyday occurrences, so this is fixed first.

- [ ] **Step 1: Write the failing test**

Create `src/components/Pagination.test.tsx`:
```ts
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Pagination from "@/components/Pagination";

const push = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(search),
}));

// jsdom has no ResizeObserver; HeroUI mounts one for overflow handling.
beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  }
});

function clickNext() {
  fireEvent.click(screen.getByRole("button", { name: /next page button/i }));
}

describe("Pagination", () => {
  it("keeps every other query param when moving to the next page", () => {
    search = "sort=newest&lang=ja";
    render(<Pagination total={10} />);
    clickNext();
    expect(push).toHaveBeenCalledWith("?sort=newest&lang=ja&page=2", { scroll: true });
  });

  it("replaces the existing page param instead of appending a second one", () => {
    search = "page=2&sort=newest";
    render(<Pagination total={10} />);
    clickNext();
    const [url] = push.mock.calls[0];
    expect(new URLSearchParams(String(url).slice(1)).getAll("page")).toEqual(["3"]);
    expect(String(url)).toContain("sort=newest");
  });

  it("reads the current page from the URL, not from internal state", () => {
    search = "page=4";
    render(<Pagination total={10} />);
    expect(screen.getByRole("button", { name: "pagination item 4 active" })).toBeInTheDocument();
  });

  it("treats a missing or unusable page param as page 1", () => {
    search = "sort=newest";
    render(<Pagination total={10} />);
    expect(screen.getByRole("button", { name: "pagination item 1 active" })).toBeInTheDocument();
  });

  it("loops from the last page back to page 1 via next", () => {
    search = "page=10";
    render(<Pagination total={10} />);
    clickNext();
    expect(push).toHaveBeenCalledWith("?page=1", { scroll: true });
  });
});
```
`fireEvent.click` is used rather than `userEvent` because that is the pattern already proven against React Aria press handlers in this repo (`src/features/favorites/FavoriteButton.test.tsx`): a click with `detail === 0` is treated by React Aria as a virtual press and fires `onPress`.

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/components/Pagination.test.tsx`
Expected: FAIL — the first test gets `"?sort=newest&lang=ja&page=2"` only by luck of ordering, the second gets a duplicated `page`, and the third/fourth report the wrong active item.

- [ ] **Step 3: Replace the state/URL block in `src/components/Pagination.tsx`**

Change the import line at the top from
```ts
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
```
to
```ts
import { useRouter, useSearchParams } from "next/navigation";
```
and replace everything from `const searchParams = useSearchParams();` down to and including the `goToPage` definition (i.e. the first nine statements of `function Pagination({ total }: { total: number })`, ending at the closing `};` of `goToPage`) with:
```tsx
  const router = useRouter();
  const searchParams = useSearchParams();

  // --- A: discovery — query preservation ---
  // The active page is derived from the URL rather than held in useState, so a
  // filter change that rewrites `?page=` (DiscoverFilters resets it to 1) is
  // reflected here immediately. The next URL is rebuilt with URLSearchParams
  // instead of a string replace, which used to miss `page=` when it was the
  // first query param and push `?page=2&page=3`.
  const rawPage = Number(searchParams.get("page"));
  const currentPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const totalPages = total >= 500 ? 500 : total;

  const goToPage = (page: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(page));
    router.push(`?${params.toString()}`, { scroll: true });
  };
  // --- end A ---
```
Everything below (`previousPage`/`nextPage` and the whole JSX tree) is unchanged. Note the existing `const totalPages = …` line further down must be deleted, since it is now part of the replaced block — after the edit there must be exactly one `totalPages` declaration.

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- --run src/components/Pagination.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 5: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
git add src/components/Pagination.tsx src/components/Pagination.test.tsx
git commit -m "fix(pagination): rebuild the page URL from URLSearchParams so other params survive"
git show --stat HEAD
```

---

### Task 6: `DiscoverFilters` on the genre pages

**Files:**
- Create: `src/features/media/DiscoverFilters.tsx`, `src/features/media/DiscoverFilters.test.tsx`
- Modify: `src/features/media/GenreGridView.tsx`, `src/app/movies/genre/[id]/page.tsx`, `src/app/series/genre/[id]/page.tsx`

**Interfaces:**
- Consumes: `paths.movieGenre`/`paths.seriesGenre` (Task 1), `parseDiscoverQuery` (Task 1), `discoverMovies`/`discoverTvShows` (Task 4), the `DISCOVER_*` constants (Task 1), HeroUI `Select`/`ListBox`/`Label`.
- Produces:
  ```ts
  // @/features/media/DiscoverFilters  (default export is the "use client" component)
  export function nextDiscoverHref(mediaType: MediaType, genreId: number, query: DiscoverQuery, patch: Partial<DiscoverQuery>): string
  export default function DiscoverFilters(props: { mediaType: MediaType; genreId: number; query: DiscoverQuery }): JSX.Element
  // @/features/media/GenreGridView  (signature change)
  export default function GenreGridView(props: { mediaType: MediaType; genreId: number; query: DiscoverQuery }): Promise<JSX.Element>
  ```

- [ ] **Step 1: Read the HeroUI Select docs before writing any JSX**

Run the MCP tool: `mcp__heroui-react__get_component_docs({ components: ["Select"] })`.
Confirm these three facts, which the code below depends on and which differ from HeroUI v2 and from `Tabs`:
1. `Select` is controlled with **`value`** and **`onChange`**, *not* `selectedKey`/`onSelectionChange`. `onChange` receives `Key | Key[] | null`.
2. The anatomy is `<Select><Label/><Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger><Select.Popover><ListBox><ListBox.Item id=… textValue=…>…<ListBox.ItemIndicator/></ListBox.Item></ListBox></Select.Popover></Select>`; `Label` and `ListBox` are imported from `@heroui/react` at top level, not as `Select.*`.
3. `Select` takes `placeholder`, `className` and `selectionMode` (default `"single"`).
If any of those has changed, adjust the JSX below to the documented API before continuing — do not write v3 API from memory.

- [ ] **Step 2: Write the failing test**

Create `src/features/media/DiscoverFilters.test.tsx`:
```tsx
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import DiscoverFilters, { nextDiscoverHref } from "@/features/media/DiscoverFilters";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  }
});

describe("nextDiscoverHref", () => {
  it("applies the patch, resets the page and keeps the other filters", () => {
    expect(
      nextDiscoverHref("movie", 28, { page: 3, sort: "popularity", year: 1999 }, { sort: "newest" }),
    ).toBe("/movies/genre/28?sort=newest&year=1999");
  });

  it("clears a filter when the patch sets it to undefined", () => {
    expect(
      nextDiscoverHref("movie", 28, { page: 1, sort: "newest", year: 1999 }, { year: undefined }),
    ).toBe("/movies/genre/28?sort=newest");
  });

  it("builds series hrefs, including the tv-only status filter", () => {
    expect(
      nextDiscoverHref("tv", 18, { page: 2, sort: "rating", minRating: 7 }, { status: "ended" }),
    ).toBe("/series/genre/18?sort=rating&rating=7&status=ended");
  });

  it("returns the bare genre path when everything is back at its default", () => {
    expect(nextDiscoverHref("movie", 28, { page: 4, sort: "newest" }, { sort: "popularity" })).toBe(
      "/movies/genre/28",
    );
  });
});

describe("DiscoverFilters", () => {
  it("renders sort, year, rating and language for movies and no status filter", () => {
    const { container } = render(
      <DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, sort: "popularity" }} />,
    );
    for (const name of ["sort", "year", "rating", "lang"]) {
      expect(container.querySelector(`[data-filter="${name}"]`)).not.toBeNull();
    }
    expect(container.querySelector('[data-filter="status"]')).toBeNull();
  });

  it("renders the tv-only status filter for series", () => {
    const { container } = render(
      <DiscoverFilters mediaType="tv" genreId={18} query={{ page: 1, sort: "popularity" }} />,
    );
    expect(container.querySelector('[data-filter="status"]')).not.toBeNull();
  });

  it("hides Reset while nothing is filtered and links it to the bare genre path once something is", () => {
    const { rerender } = render(
      <DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, sort: "popularity" }} />,
    );
    expect(screen.queryByRole("link", { name: "Reset filters" })).toBeNull();

    rerender(
      <DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, sort: "newest" }} />,
    );
    expect(screen.getByRole("link", { name: "Reset filters" })).toHaveAttribute(
      "href",
      "/movies/genre/28",
    );
  });
});
```
The URL-building logic is tested through the exported pure `nextDiscoverHref` rather than by driving the HeroUI `Select` popover in jsdom — the same extraction the repo already uses for `resolveGenreChips` in `GenreChips.tsx`. The real click-through is covered by behavior check 22 in Task 9, in a real browser.

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/features/media/DiscoverFilters.test.tsx`
Expected: FAIL — `@/features/media/DiscoverFilters` cannot be resolved.

- [ ] **Step 4: Create `src/features/media/DiscoverFilters.tsx`**

```tsx
"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Label, ListBox, Select } from "@heroui/react";
import { paths } from "@/app/paths";
import {
  DEFAULT_DISCOVER_QUERY,
  DISCOVER_LANGUAGES,
  DISCOVER_MIN_RATINGS,
  DISCOVER_SORTS,
  DISCOVER_SORT_LABELS,
  DISCOVER_YEAR_FLOOR,
  TV_STATUS_FILTERS,
  TV_STATUS_LABELS,
  type DiscoverQuery,
  type DiscoverSort,
  type MediaType,
  type TvStatusFilter,
} from "@/lib/types";

/** The "no preference" option id, shared by the year, rating, language and
 * status selects. Never a real filter value. */
const ANY = "any";

/**
 * Pure href builder: apply `patch` to `query`, reset to page 1 (a filter change
 * invalidates the current page), and hand the result to the right paths
 * builder. Exported so the URL contract is unit-tested without driving a
 * HeroUI popover in jsdom.
 */
export function nextDiscoverHref(
  mediaType: MediaType,
  genreId: number,
  query: DiscoverQuery,
  patch: Partial<DiscoverQuery>,
): string {
  const next: DiscoverQuery = { ...query, ...patch, page: 1 };
  return mediaType === "movie" ? paths.movieGenre(genreId, next) : paths.seriesGenre(genreId, next);
}

/** HeroUI's Select onChange hands back `Key | Key[] | null`. */
function selectedId(value: unknown): string {
  const key = Array.isArray(value) ? value[0] : value;
  return key == null ? ANY : String(key);
}

function Filter({
  name,
  label,
  value,
  onSelect,
  children,
}: {
  name: string;
  label: string;
  value: string;
  onSelect: (id: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div data-filter={name} className="w-[150px]">
      <Select
        className="w-full"
        value={value}
        onChange={(next) => onSelect(selectedId(next))}
        placeholder={label}
      >
        <Label>{label}</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>{children}</ListBox>
        </Select.Popover>
      </Select>
    </div>
  );
}

function Option({ id, children }: { id: string; children: string }) {
  return (
    <ListBox.Item id={id} textValue={children}>
      {children}
      <ListBox.ItemIndicator />
    </ListBox.Item>
  );
}

function DiscoverFilters({
  mediaType,
  genreId,
  query,
}: {
  mediaType: MediaType;
  genreId: number;
  query: DiscoverQuery;
}) {
  const router = useRouter();
  const currentYear = new Date().getFullYear();
  const years = Array.from(
    { length: currentYear - DISCOVER_YEAR_FLOOR + 1 },
    (_, i) => currentYear - i,
  );

  const go = (patch: Partial<DiscoverQuery>) =>
    router.push(nextDiscoverHref(mediaType, genreId, query, patch));

  const sort = query.sort ?? DEFAULT_DISCOVER_QUERY.sort;
  const isFiltered =
    sort !== DEFAULT_DISCOVER_QUERY.sort ||
    query.year !== undefined ||
    query.minRating !== undefined ||
    query.language !== undefined ||
    query.status !== undefined;

  return (
    <div className="flex flex-wrap items-end gap-3">
      <Filter
        name="sort"
        label="Sort"
        value={sort}
        onSelect={(id) => go({ sort: id as DiscoverSort })}
      >
        {DISCOVER_SORTS.map((option) => (
          <Option key={option} id={option}>
            {DISCOVER_SORT_LABELS[option]}
          </Option>
        ))}
      </Filter>

      <Filter
        name="year"
        label="Year"
        value={query.year ? String(query.year) : ANY}
        onSelect={(id) => go({ year: id === ANY ? undefined : Number(id) })}
      >
        <Option id={ANY}>Any year</Option>
        {years.map((year) => (
          <Option key={year} id={String(year)}>
            {String(year)}
          </Option>
        ))}
      </Filter>

      <Filter
        name="rating"
        label="Rating"
        value={query.minRating ? String(query.minRating) : ANY}
        onSelect={(id) => go({ minRating: id === ANY ? undefined : Number(id) })}
      >
        <Option id={ANY}>Any rating</Option>
        {DISCOVER_MIN_RATINGS.map((rating) => (
          <Option key={rating} id={String(rating)}>
            {`${rating}+`}
          </Option>
        ))}
      </Filter>

      <Filter
        name="lang"
        label="Language"
        value={query.language ?? ANY}
        onSelect={(id) => go({ language: id === ANY ? undefined : id })}
      >
        <Option id={ANY}>Any language</Option>
        {DISCOVER_LANGUAGES.map((language) => (
          <Option key={language.code} id={language.code}>
            {language.label}
          </Option>
        ))}
      </Filter>

      {mediaType === "tv" && (
        <Filter
          name="status"
          label="Status"
          value={query.status ?? ANY}
          onSelect={(id) => go({ status: id === ANY ? undefined : (id as TvStatusFilter) })}
        >
          <Option id={ANY}>Any status</Option>
          {TV_STATUS_FILTERS.map((status) => (
            <Option key={status} id={status}>
              {TV_STATUS_LABELS[status]}
            </Option>
          ))}
        </Filter>
      )}

      {isFiltered && (
        <Link
          aria-label="Reset filters"
          className="pb-2 text-sm text-white/60 underline-offset-4 transition hover:text-white hover:underline"
          href={mediaType === "movie" ? paths.movieGenre(genreId) : paths.seriesGenre(genreId)}
        >
          Reset filters
        </Link>
      )}
    </div>
  );
}

export default DiscoverFilters;
```

- [ ] **Step 5: Run, expect pass**

Run: `npm test -- --run src/features/media/DiscoverFilters.test.tsx`
Expected: PASS (7 tests).

- [ ] **Step 6: Wire the filters into `src/features/media/GenreGridView.tsx`**

Replace the whole file:
```tsx
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import DiscoverFilters from "@/features/media/DiscoverFilters";
import MediaGrid from "@/features/media/MediaGrid";
import { TmdbError } from "@/lib/tmdb/client";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import type { DiscoverQuery, MediaType } from "@/lib/types";

async function GenreGridView({
  mediaType,
  genreId,
  query,
}: {
  mediaType: MediaType;
  genreId: number;
  query: DiscoverQuery;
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

      <DiscoverFilters mediaType={mediaType} genreId={genreId} query={query} />

      {/* Keyed by the whole query so a filter change remounts the grid and its
          Suspense boundary shows the skeleton instead of the stale page. */}
      <Suspense
        key={JSON.stringify(query)}
        fallback={<ListSkeleton itemsNumber={20} />}
      >
        <MediaGrid
          title={heading}
          hideTitle
          fetchItems={() =>
            mediaType === "movie"
              ? discoverMovies({ genreId, ...query })
              : discoverTvShows({ genreId, ...query })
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

- [ ] **Step 7: Parse the filters in both genre routes**

`src/app/movies/genre/[id]/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { parseDiscoverQuery } from "@/lib/discoverQuery";

export default async function MovieGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = parseDiscoverQuery(await searchParams, "movie");

  // Validate the raw string first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and resolve the wrong genre.
  // D replaces this with @/lib/params (parseId).
  if (!/^\d+$/.test(id)) notFound();

  return <GenreGridView mediaType="movie" genreId={Number(id)} query={query} />;
}
```
`src/app/series/genre/[id]/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import GenreGridView from "@/features/media/GenreGridView";
import { parseDiscoverQuery } from "@/lib/discoverQuery";

export default async function SeriesGenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = parseDiscoverQuery(await searchParams, "tv");

  // D replaces this with @/lib/params (parseId).
  if (!/^\d+$/.test(id)) notFound();

  return <GenreGridView mediaType="tv" genreId={Number(id)} query={query} />;
}
```
The local `parsePage` helpers are deleted from both files — `parseDiscoverQuery` now produces `query.page`.

- [ ] **Step 8: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
git add src/features/media/DiscoverFilters.tsx src/features/media/DiscoverFilters.test.tsx \
        src/features/media/GenreGridView.tsx \
        "src/app/movies/genre/[id]/page.tsx" "src/app/series/genre/[id]/page.tsx"
git commit -m "feat(discovery): sort/year/rating/language/status filters on the genre pages"
git show --stat HEAD
```

---

### Task 7: `/trending`, the toggle, the Navbar link and the home row

**Files:**
- Create: `src/features/media/TrendingToggle.tsx`, `src/features/media/TrendingToggle.test.tsx`, `src/features/media/TrendingView.tsx`, `src/features/media/TrendingRow.tsx`, `src/app/trending/page.tsx`, `src/app/trending/loading.tsx`, `src/app/trending/error.tsx`
- Modify: `src/components/Navbar.tsx` (one `<li>`), `src/app/page.tsx` (one `<Suspense>` block + one import)

**Interfaces:**
- Consumes: `getTrendingMedia`/`getTrendingPeople` (Task 2), `paths.trending` (Task 1), the `TRENDING_*` constants and guards (Task 1), `MediaCard` (`@/features/media/MediaCard`, existing), `PersonCard` (`@/features/people/PersonCard`, existing — **do not modify or re-create it**; spec §3.5 B's "extract if it already exists" is already satisfied), `Pagination` (Task 5), `MediaGrid` (existing).
- Produces:
  ```ts
  // @/features/media/TrendingToggle (client)
  export default function TrendingToggle(props: { type: TrendingType; window: TrendingWindow }): JSX.Element
  // @/features/media/TrendingView (server)
  export default function TrendingView(props: { type: TrendingType; window: TrendingWindow; page: number }): Promise<JSX.Element>
  // @/features/media/TrendingRow (server, optional section: returns null when empty)
  export default function TrendingRow(): Promise<JSX.Element | null>
  ```

- [ ] **Step 1: Read the HeroUI Tabs docs before writing any JSX**

Run the MCP tool: `mcp__heroui-react__get_component_docs({ components: ["Tabs"] })`.
Confirm: `Tabs` takes **`selectedKey`** / `defaultSelectedKey` / **`onSelectionChange(key)`** (unlike `Select`, which uses `value`/`onChange`); the anatomy is `<Tabs><Tabs.ListContainer><Tabs.List aria-label=…><Tabs.Tab id=…>…<Tabs.Indicator/></Tabs.Tab></Tabs.List></Tabs.ListContainer><Tabs.Panel id=…/></Tabs>`. `src/features/search/SearchTabs.tsx` is the existing in-repo example of the same shape. Adjust the code below if the docs disagree.

- [ ] **Step 2: Write the failing test**

Create `src/features/media/TrendingToggle.test.tsx`:
```tsx
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import TrendingToggle from "@/features/media/TrendingToggle";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  }
});

describe("TrendingToggle", () => {
  it("renders a tab per type and per window, with the current ones selected", () => {
    render(<TrendingToggle type="tv" window="week" />);
    for (const name of ["Movies", "Series", "People", "Today", "This week"]) {
      expect(screen.getByRole("tab", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("tab", { name: "Series" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "This week" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Movies" })).toHaveAttribute("aria-selected", "false");
  });

  it("pushes a trending URL that keeps the window when the type changes", () => {
    render(<TrendingToggle type="movie" window="week" />);
    fireEvent.click(screen.getByRole("tab", { name: "People" }));
    expect(push).toHaveBeenCalledWith("/trending?type=person&window=week");
  });

  it("pushes a trending URL that keeps the type when the window changes", () => {
    render(<TrendingToggle type="person" window="day" />);
    fireEvent.click(screen.getByRole("tab", { name: "This week" }));
    expect(push).toHaveBeenCalledWith("/trending?type=person&window=week");
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/features/media/TrendingToggle.test.tsx`
Expected: FAIL — `@/features/media/TrendingToggle` cannot be resolved.

- [ ] **Step 4: Create `src/features/media/TrendingToggle.tsx`**

```tsx
"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { Tabs } from "@heroui/react";
import { paths } from "@/app/paths";
import {
  TRENDING_TYPE_LABELS,
  TRENDING_TYPES,
  TRENDING_WINDOW_LABELS,
  TRENDING_WINDOWS,
  type TrendingType,
  type TrendingWindow,
} from "@/lib/types";

/**
 * Two URL-driven tab strips. Neither holds state: the selected key always
 * comes from the props the server read out of the URL, and a selection pushes
 * a new URL (dropping `page`, since page 3 of "movies today" is meaningless
 * for "people this week").
 */
function TrendingToggle({ type, window }: { type: TrendingType; window: TrendingWindow }) {
  const router = useRouter();

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Tabs
        selectedKey={type}
        onSelectionChange={(key) =>
          router.push(paths.trending({ type: key as TrendingType, window }))
        }
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="Trending media type">
            {TRENDING_TYPES.map((option) => (
              <Tabs.Tab key={option} id={option}>
                {TRENDING_TYPE_LABELS[option]}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>

      <Tabs
        selectedKey={window}
        onSelectionChange={(key) =>
          router.push(paths.trending({ type, window: key as TrendingWindow }))
        }
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="Trending time window">
            {TRENDING_WINDOWS.map((option) => (
              <Tabs.Tab key={option} id={option}>
                {TRENDING_WINDOW_LABELS[option]}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>
    </div>
  );
}

export default TrendingToggle;
```

- [ ] **Step 5: Run, expect pass**

Run: `npm test -- --run src/features/media/TrendingToggle.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 6: Create `src/features/media/TrendingView.tsx`**

```tsx
import React from "react";
import { notFound } from "next/navigation";
import Pagination from "@/components/Pagination";
import MediaCard from "@/features/media/MediaCard";
import TrendingToggle from "@/features/media/TrendingToggle";
import PersonCard from "@/features/people/PersonCard";
import { TmdbError } from "@/lib/tmdb/client";
import { getTrendingMedia, getTrendingPeople } from "@/lib/tmdb/trending";
import type { TrendingType, TrendingWindow } from "@/lib/types";

/** Same grid classes MediaGrid and SearchResults use. */
const GRID_CLASSES = "grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4";

/** The trending list is required data (spec §4): a TMDB 404 is notFound(),
 * anything else reaches the route's error.tsx. */
function required<T>(e: unknown): T {
  if (e instanceof TmdbError && e.status === 404) notFound();
  throw e;
}

async function TrendingView({
  type,
  window,
  page,
}: {
  type: TrendingType;
  window: TrendingWindow;
  page: number;
}) {
  const people =
    type === "person"
      ? await getTrendingPeople(window, page).catch(required<never>)
      : null;
  const media =
    type === "person"
      ? null
      : await getTrendingMedia(type, window, page).catch(required<never>);

  const totalPages = (people ?? media)!.totalPages;
  const isEmpty = (people?.items.length ?? media?.items.length ?? 0) === 0;

  return (
    <div className="flex flex-col gap-8">
      <TrendingToggle type={type} window={window} />

      {isEmpty ? (
        <p className="py-16 text-center text-white/60">Nothing is trending here right now.</p>
      ) : (
        <>
          <div className={GRID_CLASSES}>
            {people
              ? people.items.map((person) => <PersonCard key={person.id} person={person} />)
              : media!.items.map((item) => (
                  <MediaCard key={`${item.mediaType}-${item.id}`} media={item} />
                ))}
          </div>
          <Pagination total={totalPages} />
        </>
      )}
    </div>
  );
}

export default TrendingView;
```

- [ ] **Step 7: Create the `/trending` route files**

`src/app/trending/page.tsx`:
```tsx
import Container from "@/components/Container";
import TrendingView from "@/features/media/TrendingView";
import {
  DEFAULT_TRENDING_TYPE,
  DEFAULT_TRENDING_WINDOW,
  isTrendingType,
  isTrendingWindow,
} from "@/lib/types";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1.
 * D replaces this with @/lib/params. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function TrendingPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; window?: string; page?: string }>;
}) {
  const { type, window, page } = await searchParams;

  // Spec §3.3: an unknown type/window falls back to the default, never 404s.
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Trending</h1>
      <TrendingView
        type={isTrendingType(type) ? type : DEFAULT_TRENDING_TYPE}
        window={isTrendingWindow(window) ? window : DEFAULT_TRENDING_WINDOW}
        page={parsePage(page)}
      />
    </Container>
  );
}
```
`src/app/trending/loading.tsx`:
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
`src/app/trending/error.tsx`:
```tsx
"use client";
import { useEffect } from "react";
import Container from "@/components/Container";

export default function TrendingError({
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
      <p className="text-xl text-white">Could not load what is trending right now.</p>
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

- [ ] **Step 8: Create `src/features/media/TrendingRow.tsx` (the home row)**

```tsx
import React from "react";
import { paths } from "@/app/paths";
import MediaGrid from "@/features/media/MediaGrid";
import { getTrendingMedia } from "@/lib/tmdb/trending";

/**
 * Optional section (spec §4): the home page must still render if TMDB's
 * trending endpoint is down, so this catches, warns and renders nothing.
 * The page is fetched here rather than inside MediaGrid so "no items" can
 * mean "no section" instead of "a heading above an empty grid"; MediaGrid
 * then receives the already-resolved page as its thunk.
 */
async function TrendingRow() {
  const page = await getTrendingMedia("movie", "week").catch((e: unknown) => {
    console.warn("trending row unavailable for the home page", e);
    return null;
  });

  if (!page || page.items.length === 0) return null;

  return (
    <MediaGrid
      title="Trending This Week"
      href={paths.trending({ type: "movie", window: "week" })}
      fetchItems={() => Promise.resolve(page)}
    />
  );
}

export default TrendingRow;
```

- [ ] **Step 9: Insert the row on the home page**

In `src/app/page.tsx`, add the import next to the existing `MediaGrid` import:
```tsx
import TrendingRow from "@/features/media/TrendingRow";
```
and insert this as the **first child inside `<Container className="flex flex-col gap-12">`**, directly above the existing `{movieRows.map((row) => (` line:
```tsx
        <Suspense fallback={<ListSkeleton />}>
          <TrendingRow />
        </Suspense>

```
(Sub-project D inserts `<RecentlyViewed />` directly after this block.)

- [ ] **Step 10: Add the Navbar link**

In `src/components/Navbar.tsx`, inside `NavbarLinks()`, insert this **between the brand `<li>`'s closing `</li>` and the `<NavbarDropdown title="Movies" …/>` line**:
```tsx
      <li className="box-border list-none text-base whitespace-nowrap">
        <Link className={NAV_LINK_CLASSES} href={paths.trending()}>
          Trending
        </Link>
      </li>

```
No import is needed: `Link` (HeroUI), `paths` and `NAV_LINK_CLASSES` are already in scope in that file.

- [ ] **Step 11: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```
`npm run build` must list `/trending` in its route table. Then:
```bash
git add src/features/media/TrendingToggle.tsx src/features/media/TrendingToggle.test.tsx \
        src/features/media/TrendingView.tsx src/features/media/TrendingRow.tsx \
        src/app/trending/page.tsx src/app/trending/loading.tsx src/app/trending/error.tsx \
        src/components/Navbar.tsx src/app/page.tsx
git commit -m "feat(discovery): /trending page with type+window toggles, nav link and home trending row"
git show --stat HEAD
```

---

### Task 8: `RelatedTabs` — Similar / Recommended on both detail pages

**Files:**
- Create: `src/features/media/RelatedTabs.tsx`, `src/features/media/RelatedTabs.test.tsx`, `src/features/media/RelatedSection.tsx`
- Modify: `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`

**Interfaces:**
- Consumes: `getSimilarMovies` (`@/lib/tmdb/movies`), `getSimilarTvShows` (`@/lib/tmdb/series`), `getMovieRecommendations`/`getTvRecommendations` (Task 3), `MediaCard` (existing), `Heading` (existing, `as="h2"` only), HeroUI `Tabs`.
- Produces:
  ```ts
  // @/features/media/RelatedTabs (client)
  export default function RelatedTabs(props: { mediaType: MediaType; similar: MediaSummary[]; recommended: MediaSummary[] }): JSX.Element | null
  // @/features/media/RelatedSection (server)
  export default function RelatedSection(props: { mediaType: MediaType; id: string }): Promise<JSX.Element | null>
  ```

- [ ] **Step 1: Read the HeroUI Tabs docs**

Run `mcp__heroui-react__get_component_docs({ components: ["Tabs"] })` again (a fresh subagent implementing this task has not seen Task 7's fetch). Confirm `defaultSelectedKey` and `Tabs.Panel id=…` exist as used below.

- [ ] **Step 2: Write the failing test**

Create `src/features/media/RelatedTabs.test.tsx`:
```tsx
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RelatedTabs from "@/features/media/RelatedTabs";
import type { MediaSummary } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  }
});

const item = (id: number, title: string): MediaSummary => ({
  mediaType: "movie",
  id,
  title,
  overview: "",
  posterPath: null,
  backdropPath: "/b.jpg",
  releaseDate: "2021-12-15",
  rating: 8,
  genres: [],
});

describe("RelatedTabs", () => {
  it("renders nothing when both sides are empty", () => {
    const { container } = render(
      <RelatedTabs mediaType="movie" similar={[]} recommended={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a plain titled grid, with no tabs, when only similar has items", () => {
    render(<RelatedTabs mediaType="movie" similar={[item(1, "Alpha")]} recommended={[]} />);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText("Similar Movies")).toBeInTheDocument();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
  });

  it("renders a plain titled grid, with no tabs, when only recommended has items", () => {
    render(<RelatedTabs mediaType="tv" similar={[]} recommended={[item(2, "Beta")]} />);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText("Recommended Tv Shows")).toBeInTheDocument();
  });

  it("renders both tabs with Similar selected first when both sides have items", () => {
    render(
      <RelatedTabs mediaType="movie" similar={[item(1, "Alpha")]} recommended={[item(2, "Beta")]} />,
    );
    expect(screen.getByRole("tab", { name: "Similar" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Recommended" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    expect(screen.getByText("Alpha")).toBeInTheDocument();
  });

  it("switches to the recommended grid when the Recommended tab is pressed", () => {
    render(
      <RelatedTabs mediaType="movie" similar={[item(1, "Alpha")]} recommended={[item(2, "Beta")]} />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Recommended" }));
    expect(screen.getByRole("tab", { name: "Recommended" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Beta")).toBeInTheDocument();
  });

  it("shows at most four cards per side, matching the grid it replaces", () => {
    const many = Array.from({ length: 9 }, (_, i) => item(i + 1, `Title ${i + 1}`));
    render(<RelatedTabs mediaType="movie" similar={many} recommended={[]} />);
    expect(screen.getByText("Title 4")).toBeInTheDocument();
    expect(screen.queryByText("Title 5")).toBeNull();
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/features/media/RelatedTabs.test.tsx`
Expected: FAIL — `@/features/media/RelatedTabs` cannot be resolved.

- [ ] **Step 4: Create `src/features/media/RelatedTabs.tsx`**

```tsx
"use client";
import React from "react";
import { Tabs } from "@heroui/react";
import Heading from "@/components/Heading";
import MediaCard from "@/features/media/MediaCard";
import type { MediaSummary, MediaType } from "@/lib/types";

/** Same grid classes MediaGrid uses, and the same card count its default
 * `displayCount` gave the "Similar Movies" row this component replaces. */
const GRID_CLASSES = "grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4";
const RELATED_LIMIT = 4;

function RelatedGrid({ items }: { items: MediaSummary[] }) {
  return (
    <div className={GRID_CLASSES}>
      {items.slice(0, RELATED_LIMIT).map((media) => (
        <MediaCard key={`${media.mediaType}-${media.id}`} media={media} />
      ))}
    </div>
  );
}

/** Heading used when only one of the two lists has items and the tab strip
 * would be a one-item menu. Keeps the wording the page had before tabs. */
function soloTitle(mediaType: MediaType, kind: "similar" | "recommended") {
  const noun = mediaType === "movie" ? "Movies" : "Tv Shows";
  return kind === "similar" ? `Similar ${noun}` : `Recommended ${noun}`;
}

function SoloSection({ title, items }: { title: string; items: MediaSummary[] }) {
  return (
    <div className="flex flex-col gap-4">
      <Heading as="h2">{title}</Heading>
      <RelatedGrid items={items} />
    </div>
  );
}

function RelatedTabs({
  mediaType,
  similar,
  recommended,
}: {
  mediaType: MediaType;
  similar: MediaSummary[];
  recommended: MediaSummary[];
}) {
  const hasSimilar = similar.length > 0;
  const hasRecommended = recommended.length > 0;

  if (!hasSimilar && !hasRecommended) return null;
  if (!hasRecommended) {
    return <SoloSection title={soloTitle(mediaType, "similar")} items={similar} />;
  }
  if (!hasSimilar) {
    return <SoloSection title={soloTitle(mediaType, "recommended")} items={recommended} />;
  }

  return (
    <Tabs defaultSelectedKey="similar">
      <Tabs.ListContainer>
        <Tabs.List aria-label="Related titles">
          <Tabs.Tab id="similar">
            Similar
            <Tabs.Indicator />
          </Tabs.Tab>
          <Tabs.Tab id="recommended">
            Recommended
            <Tabs.Indicator />
          </Tabs.Tab>
        </Tabs.List>
      </Tabs.ListContainer>
      <Tabs.Panel className="pt-4" id="similar">
        <RelatedGrid items={similar} />
      </Tabs.Panel>
      <Tabs.Panel className="pt-4" id="recommended">
        <RelatedGrid items={recommended} />
      </Tabs.Panel>
    </Tabs>
  );
}

export default RelatedTabs;
```

- [ ] **Step 5: Run, expect pass**

Run: `npm test -- --run src/features/media/RelatedTabs.test.tsx`
Expected: PASS (6 tests).

- [ ] **Step 6: Create `src/features/media/RelatedSection.tsx`**

```tsx
import React from "react";
import RelatedTabs from "@/features/media/RelatedTabs";
import { getSimilarMovies } from "@/lib/tmdb/movies";
import { getMovieRecommendations, getTvRecommendations } from "@/lib/tmdb/recommendations";
import { getSimilarTvShows } from "@/lib/tmdb/series";
import type { MediaSummary, MediaType, Paginated } from "@/lib/types";

/** Both lists are optional sections (spec §4): one failing must not take the
 * other — or the page — down, which is why this is allSettled rather than all. */
function itemsOf(
  result: PromiseSettledResult<Paginated<MediaSummary>>,
  label: string,
  id: string,
): MediaSummary[] {
  if (result.status === "fulfilled") return result.value.items;
  console.warn(`${label} unavailable for ${id}`, result.reason);
  return [];
}

async function RelatedSection({ mediaType, id }: { mediaType: MediaType; id: string }) {
  const [similar, recommended] =
    mediaType === "movie"
      ? await Promise.allSettled([getSimilarMovies(id), getMovieRecommendations(id)])
      : await Promise.allSettled([getSimilarTvShows(id), getTvRecommendations(id)]);

  return (
    <RelatedTabs
      mediaType={mediaType}
      similar={itemsOf(similar, "similar titles", id)}
      recommended={itemsOf(recommended, "recommendations", id)}
    />
  );
}

export default RelatedSection;
```

- [ ] **Step 7: Swap the Similar grid in `src/features/movies/MovieDetailsView.tsx`**

This is spec §3.4 slot 10 ("`RelatedTabs` (A) replacing the existing Similar grid"). Three edits, no reordering:

1. Delete the now-unused `MediaGrid` import line:
   ```tsx
   import MediaGrid from "@/features/media/MediaGrid";
   ```
   and add in its place:
   ```tsx
   import RelatedSection from "@/features/media/RelatedSection";
   ```
2. Change the movies import line from
   ```tsx
   import { getMovieDetails, getMovieVideos, getSimilarMovies } from "@/lib/tmdb/movies";
   ```
   to
   ```tsx
   import { getMovieDetails, getMovieVideos } from "@/lib/tmdb/movies";
   ```
3. Replace this block (currently between the `MovieReviews` Suspense and the `{movie.collection && (` line):
   ```tsx
        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarMovies(id)} title="Similar Movies" />
        </Suspense>
   ```
   with:
   ```tsx
        <Suspense fallback={<ListSkeleton />}>
          <RelatedSection mediaType="movie" id={id} />
        </Suspense>
   ```

- [ ] **Step 8: Swap the Similar grid in `src/features/series/SeriesDetailsView.tsx`**

1. Replace the `MediaGrid` import line with `import RelatedSection from "@/features/media/RelatedSection";`.
2. Change
   ```tsx
   import { getSimilarTvShows, getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";
   ```
   to
   ```tsx
   import { getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";
   ```
3. Replace the last block inside `Container`:
   ```tsx
        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarTvShows(id)} title="Similar Tv Shows" />
        </Suspense>
   ```
   with:
   ```tsx
        <Suspense fallback={<ListSkeleton />}>
          <RelatedSection mediaType="tv" id={id} />
        </Suspense>
   ```

- [ ] **Step 9: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
git add src/features/media/RelatedTabs.tsx src/features/media/RelatedTabs.test.tsx \
        src/features/media/RelatedSection.tsx \
        src/features/movies/MovieDetailsView.tsx src/features/series/SeriesDetailsView.tsx
git commit -m "feat(discovery): replace the Similar grid with Similar/Recommended tabs"
git show --stat HEAD
```

---

### Task 9: Visual + behavior harness

**Files:**
- Modify: `scripts/visual/shoot.mjs`, `scripts/visual/behavior.mjs`, `scripts/visual/README.md`, `scripts/visual/baseline/*`

**Interfaces:** none (harness only).

- [ ] **Step 1: Add the `trending` slug to `shoot.mjs`**

In `scripts/visual/shoot.mjs`, add one entry to `STATIC_PAGES` (around line 31), directly after the `home` entry:
```js
  { slug: 'trending', path: '/trending' },
```
No fixed-id push is needed — `/trending` takes no path params. This is the only new slug sub-project A adds (spec §5).

- [ ] **Step 2: Add behavior checks 21–24 to `behavior.mjs`**

Insert immediately before the existing `await browser.close();` line (after check 20):
```js
await test('21. /trending type and window tabs drive the URL and swap the grid', D, async (page) => {
  await page.goto(base + '/trending', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const cardsBefore = await page.locator('h4.truncate').count();
  if (cardsBefore < 1) throw new Error('no cards on the default /trending view');
  await page.getByRole('tab', { name: 'This week' }).click();
  await page.waitForURL((u) => u.searchParams.get('window') === 'week', { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.getByRole('tab', { name: 'People' }).click();
  await page.waitForURL((u) => u.searchParams.get('type') === 'person', { timeout: 15000 });
  await page.waitForTimeout(1500);
  const personLinks = await page.locator('a[href^="/people/"]').count();
  if (personLinks < 1) throw new Error('no PersonCards after selecting the People tab');
  return `movies=${cardsBefore} cards -> people=${personLinks} cards, url=${new URL(page.url()).search}`;
});

await test('22. genre page sort filter pushes sort= , resets page and changes the grid', D, async (page) => {
  await page.goto(base + '/movies/genre/28?page=3', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const firstBefore = await page.locator('h4.truncate').first().textContent();
  await page.locator('[data-filter="sort"] button').first().click();
  await page.waitForTimeout(500);
  await page.getByRole('option', { name: 'Newest first' }).click();
  await page.waitForURL((u) => u.searchParams.get('sort') === 'newest', { timeout: 15000 });
  await page.waitForTimeout(2000);
  const url = new URL(page.url());
  if (url.searchParams.get('page')) throw new Error('page was not reset: ' + url.search);
  const firstAfter = await page.locator('h4.truncate').first().textContent();
  if (firstAfter === firstBefore) throw new Error('grid did not change after sorting by newest');
  const reset = page.getByRole('link', { name: 'Reset filters' });
  if (!(await reset.count())) throw new Error('Reset filters link did not appear');
  return `sort=newest, page reset, first card "${firstBefore}" -> "${firstAfter}"`;
});

await test('23. RelatedTabs on a movie page switch Similar -> Recommended', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const similar = page.getByRole('tab', { name: 'Similar' });
  if (!(await similar.count())) throw new Error('no Similar tab on the movie page');
  const before = await page.getByRole('tabpanel').first().textContent();
  await page.getByRole('tab', { name: 'Recommended' }).click();
  await page.waitForTimeout(1000);
  const selected = await page.getByRole('tab', { name: 'Recommended' }).getAttribute('aria-selected');
  if (selected !== 'true') throw new Error('Recommended tab did not become selected');
  const after = await page.getByRole('tabpanel').first().textContent();
  if (after === before) throw new Error('tab panel content did not change');
  return 'Similar -> Recommended swapped the grid';
});

await test('24. pagination preserves other query params and never duplicates page', D, async (page) => {
  await page.goto(base + '/movies/genre/28?sort=newest', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const next = page.getByRole('button', { name: /next page button/i }).first();
  await next.click();
  await page.waitForURL((u) => u.searchParams.get('page') === '2', { timeout: 15000 });
  const first = new URL(page.url());
  if (first.searchParams.get('sort') !== 'newest') throw new Error('lost sort: ' + first.search);
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /next page button/i }).first().click();
  await page.waitForURL((u) => u.searchParams.get('page') === '3', { timeout: 15000 });
  const second = new URL(page.url());
  if (second.searchParams.getAll('page').length !== 1)
    throw new Error('duplicate page param: ' + second.search);
  if (second.searchParams.get('sort') !== 'newest') throw new Error('lost sort: ' + second.search);
  return `page 1 -> 2 -> 3 keeping "${second.search}"`;
});
```

- [ ] **Step 3: Build, serve and run the harness**

```bash
cd "/Users/moshehaby/Projects/Next JS/watch-wave"
npm run build
PORT=3100 npm run start &
sleep 8
node scripts/visual/behavior.mjs http://localhost:3100
npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3100
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
cat scripts/visual/out/report/report.md
```
Expected: `24/24 behaviour tests passed` (plus the 5 `spa-nav.mjs` checks when run through `npm run visual:behavior`). If check 22 cannot find `[data-filter="sort"] button`, read the rendered HTML before changing the check — the wrapper `div[data-filter]` is this plan's own markup and must be present.

- [ ] **Step 4: Read every diff PNG, then re-baseline only the intentional changes**

Read each `scripts/visual/out/report/*.diff.png` before touching the baseline. The expected, intentional diffs are:

| Slug | Why it changes |
|---|---|
| `trending` | brand-new page, no previous baseline |
| `home` | new "Trending This Week" row as the first row inside `Container` |
| `movies-genre-28` | new `DiscoverFilters` row between the `<h1>` and the grid |
| `series-genre-18` | same, plus the tv-only Status select |
| `movies-969681` | Similar grid replaced by the Similar/Recommended tab strip |
| `series-51025` | same (may render as a single titled grid if TMDB has no recommendations for 51025) |
| `movies-634649` | same |
| every other existing slug, **768 and 1440 only** | the Navbar gained a "Trending" link, which shifts the desktop link row on every page; the 390 px shots are unaffected because that row is `hidden sm:flex` |

That last row is this plan's ruling (7): the same whole-baseline refresh the navbar SearchBox required. Re-baseline each slug with the documented procedure in `scripts/visual/README.md` ("Re-baselining"):
```bash
cp scripts/visual/out/candidate/<slug>-*.png scripts/visual/baseline/
node -e '
const fs=require("fs");
const b=JSON.parse(fs.readFileSync("scripts/visual/baseline/manifest.json"));
const c=JSON.parse(fs.readFileSync("scripts/visual/out/candidate/manifest.json"));
const slug="<slug>";
const cand=c.pages.find(q=>q.slug===slug);
b.pages = b.pages.some(p=>p.slug===slug) ? b.pages.map(p=>p.slug===slug?cand:p) : [...b.pages, cand];
fs.writeFileSync("scripts/visual/baseline/manifest.json",JSON.stringify(b,null,2));
'
```
Repeat per slug, then re-run `npm run visual:diff` once and confirm the report is clean apart from differences you can name. **If a diff shows a change to layout, spacing, colors, typography or card chrome on a page this plan did not touch, treat it as a regression and fix the code — do not re-baseline it.**

- [ ] **Step 5: Update `scripts/visual/README.md`**

Three additive edits:
1. In the opening paragraph, change "16 pages" to "17 pages".
2. Add a paragraph after the genre-pages paragraph:
   ```
   `/trending` (slug `trending`) is shot with no query string, i.e. the default
   movie/day view. Like the `?list=` pages it is a live TMDB ranking — see "Live
   data drift" — and its two tab strips (type and window) are exercised by
   behavior check 21 rather than by extra screenshots.
   ```
3. In the "Running" section, change "20 interaction checks" to "24 interaction checks" and append to that list: "the `/trending` type/window tabs, the genre page's sort filter resetting the page and changing the grid, the detail page's Similar/Recommended tab switch, and pagination preserving other query params without duplicating `page`".
4. In "Live data drift", add `/trending` to the bulleted list of live-ranked pages, and add to the "Similar/related rows" bullet that the row is now a Similar/Recommended tab strip whose default panel is Similar.
5. Append a re-baseline note dated today:
   ```
   2026-09-12 — Discovery (sub-project A): `trending` added as a new baseline.
   `home` re-baselined for the new "Trending This Week" row; `movies-genre-28`
   and `series-genre-18` for the new DiscoverFilters row; `movies-969681`,
   `series-51025` and `movies-634649` for the Similar grid becoming a
   Similar/Recommended tab strip. Every remaining slug was re-baselined at 768
   and 1440 only, for the new "Trending" link in the navbar link row (390 is
   unaffected: that row is `hidden sm:flex`) — the same whole-baseline refresh
   the navbar SearchBox required on 2026-09-12. All diff PNGs were read first.
   ```

- [ ] **Step 6: Stop the server, verify and commit**

```bash
kill $(lsof -ti:3100)
npm run lint && npx tsc --noEmit && npm test -- --run
git add scripts/visual/shoot.mjs scripts/visual/behavior.mjs scripts/visual/README.md scripts/visual/baseline
git commit -m "test(discovery): harness slug trending, behavior checks 21-24 and re-baselines"
git show --stat HEAD
```

---

### Task 10: `CLAUDE.md`

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:** none (documentation).

- [ ] **Step 1: Add the route to the Layout section**

In the `## Layout` section's routes bullet, insert `/trending`, and extend the two genre routes with their new query params, so the bullet reads (changed fragments shown in place):
```
- `src/app/` routes: `/`, `/trending?type=&window=&page=`, `/movies?list=`, `/movies/[id]`, `/movies/genre/[id]?page&sort&year&rating&lang`, `/series?list=`, `/series/[id]`, `/series/[id]/season/[seasonNumber]`, `/series/[id]/season/[seasonNumber]/episode/[episodeNumber]`, `/series/genre/[id]?page&sort&year&rating&lang&status`, `/people/[id]`, `/search`, `/favorites`, `/auth`, `/profiles`, `/api/auth/[...nextauth]`.
```

- [ ] **Step 2: Add the new modules to the `lib/tmdb` bullet**

Extend the existing `src/lib/tmdb/` bullet's file list with `trending.ts`, `recommendations.ts` (`discover.ts` is already listed), i.e. append `, trending.ts, recommendations.ts` before the closing `; raw types stay inside).`

- [ ] **Step 3: Add the data-flow notes**

Append these bullets to the end of the `## Data flow` section:
```markdown
- `/trending` reads `?type=movie|tv|person&window=day|week&page=`; an unknown `type`/`window` silently falls back to `movie`/`day` (never `notFound()`), while the list itself is required data (TMDB 404 → `notFound()`). `getTrendingMedia`/`getTrendingPeople` live in `src/lib/tmdb/trending.ts`; `getMovies("trending")`/`getTvShows("trending")` are unrelated and still hit `/trending/{movie,tv}/day` for the home Slider and the `?list=trending` pages.
- The home page's "Trending This Week" row (`features/media/TrendingRow.tsx`) is an optional section: it catches, `console.warn`s and renders nothing, so a TMDB outage cannot blank the home page.
- Genre pages parse their filters with `parseDiscoverQuery` (`src/lib/discoverQuery.ts`, a zod `safeParse` per field): an invalid `sort`/`year`/`rating`/`lang`/`status` value is dropped and the default is used — only an unknown genre *id* still `notFound()`s. `src/lib/tmdb/discover.ts`'s `discoverParams` is the single place `DiscoverQuery` becomes TMDB params; `sort=rating` and `minRating` both want a `vote_count.gte`, and the larger (200) wins. `language` maps to `with_original_language`, never to `language` (which `tmdbFetch` pins to `en-US`).
- Both detail pages end with `RelatedSection` (`features/media/RelatedSection.tsx`), which `Promise.allSettled`s "similar" and "recommendations" and hands both to the client `RelatedTabs`. Each side is optional: if one fails or is empty the other renders as a plain titled grid with no tabs, and if both are empty the section renders nothing.
- `Pagination` rebuilds the next URL from `URLSearchParams`, so every other query param (`list`, `q`, `tab`, and all the discover filters) survives a page change, and the highlighted page number is read from the URL rather than component state.
```

- [ ] **Step 4: Note the new component vocabulary in the Layout section**

Append to the `## Layout` section, after the Navbar/Pagination bullet:
```markdown
- `features/media/DiscoverFilters.tsx` and `features/media/TrendingToggle.tsx` are URL-driven client components: they hold no state, render HeroUI `Select`/`Tabs`, and push a href built by `paths.*`. `DiscoverFilters` exports the pure `nextDiscoverHref` so the URL contract is unit-tested without driving a popover in jsdom; its per-filter wrapper `div`s carry `data-filter="sort|year|rating|lang|status"`, which the Playwright behavior checks select on.
```

- [ ] **Step 5: Verify and commit**

```bash
npm run lint && npx tsc --noEmit && npm test -- --run
git add CLAUDE.md
git commit -m "docs(discovery): document /trending, discover filters and the related tabs"
git show --stat HEAD
```

---

## Merge notes (for the merge-resolution agent)

Merge order is **D → A → B → C**. When A lands:

- `src/app/paths.ts` — A rewrote `movieGenre`/`seriesGenre` and appended `trending` plus two module-level helpers (`discoverQuery`, `withQuery`) above the `paths` object. B's `people` and C's `keyword`/`network` go **after** `trending`, still inside the object. `withPage` is still used by `paths.search`; do not delete it.
- `src/lib/tmdb/discover.ts` — A owns the file. C must **delete** its temporary `// --- C: temporary until A merges ---` stub block; A's `DiscoverMovieParams`/`DiscoverTvParams` already carry `keywordId` and `networkId`.
- `src/lib/tmdb/types.raw.ts` — A's block is headed `// --- A: discovery ---` and appended at the end; B's and C's blocks append after it.
- `src/components/Navbar.tsx` — A's `<li>` sits between the brand `<li>` and `<NavbarDropdown title="Movies" …/>`. B's "People" `<li>` goes after `<NavbarDropdown title="Tv Shows" …/>`, before the Torrent Search `<li>`; B's palette trigger goes in the `hidden sm:flex` SearchBox slot. Final desktop order: brand, Trending, Movies, Tv Shows, People, Torrent Search.
- `src/app/page.tsx` — A's `<Suspense><TrendingRow /></Suspense>` is the first child of `Container`; D's `<RecentlyViewed />` goes directly after it. If D merged first and placed `RecentlyViewed` as the first child, move A's block above it (spec §3.5 D: "under the trending row").
- Detail views — A replaced the Similar `MediaGrid` Suspense block with `<Suspense fallback={<ListSkeleton />}><RelatedSection mediaType="…" id={id} /></Suspense>` at spec §3.4 slot 10, and removed the now-unused `MediaGrid`/`getSimilar*` imports. **C's `KeywordChips` anchors on this block** (slot 11 is directly after it). B's `KeyCrew` goes after `<MovieFacts movie={movie} />` / `<SeriesFacts show={show} />`, far above it. `ListSkeleton` is still imported in both views (the Cast/Videos fallbacks use it); do not remove that import.
- Genre pages and `/trending` `page.tsx` keep a local `parsePage` (or, for the genre pages, `parseDiscoverQuery`'s page field) plus the `/^\d+$/` id guard, each with a `// D replaces this with @/lib/params` comment. Switch them to D's `parsePage`/`parseId` after the merge; `parseDiscoverQuery` itself stays (it does far more than page parsing).
- `generateMetadata` for `/trending` is not in this plan (spec §2/§3.5 D: the merge agent adds it with D's `buildMetadata` after the merge).
- Harness: A's behavior checks are 21–24 and A's only new slug is `trending`. A re-baselined the whole baseline set at 768/1440 for the Navbar link — re-run the full harness once per merge and expect further navbar-row shifts when B's "People" link lands.

---

## Self-review

**1. Spec coverage**

| Spec requirement | Task |
|---|---|
| §3.2 `lib/tmdb/trending.ts`, `getTrending…` for movie/tv/person × day/week | 2 (two functions — ruling 1) |
| §3.2 `lib/tmdb/recommendations.ts`, `getMovieRecommendations` / `getTvRecommendations` | 3 |
| §3.2 `discover.ts` extended: `genreId?`, `keywordId?`, `networkId?`, page, sort, year, minRating, language, status | 4 |
| §3.2 sort mapping (`popularity.desc`; `vote_average.desc` + `vote_count.gte=200`; `primary_release_date.desc`/`first_air_date.desc` + `.lte=today`), year → `primary_release_year`/`first_air_date_year`, status → `with_status=0|3`, minRating → `vote_average.gte` + `vote_count.gte=100` | 4 (all eight assertions in `discoverParams` tests) |
| §3.2 `lib/types/discover.ts`: `DiscoverSort`, `TvStatusFilter`, `DiscoverQuery`, `DISCOVER_LANGUAGES` (11 codes), `DEFAULT_DISCOVER_QUERY` | 1 |
| §3.2 `lib/types/trending.ts`: `TrendingType`, `TrendingWindow` | 1 |
| §3.3 `/trending?type&window&page`, unknown values fall back, person results use `PersonCard` | 7 |
| §3.3 `paths.trending({ type?, window?, page? })` | 1 |
| §3.3 genre routes gain `sort/year/rating/lang[/status]`, `paths.movieGenre(id, query?)`/`seriesGenre(id, query?)` replacing `(id, page?)`, all callers and tests updated | 1 (grep in Step 8: `GenreChips.tsx:25` is the only non-test caller), 6 |
| §3.3 invalid filter values dropped server-side with zod `safeParse` per field, never `notFound()` | 1 (`parseDiscoverQuery`) |
| §3.4 slot 10: `RelatedTabs` replaces the Similar grid on both detail pages | 8 |
| §3.5 `TrendingView` reads type/window/page, renders `TrendingToggle` + card grid + `Pagination` | 7 |
| §3.5 home "Trending This Week" `MediaGrid` from `getTrendingMedia("movie","week")`, first row in `Container`, linking to `paths.trending({type:"movie",window:"week"})` | 7 (`TrendingRow`) |
| §3.5 `RelatedTabs`: HeroUI `Tabs` Similar/Recommended, each grid optional, one → no tabs, neither → nothing, fetching in the server view with `Promise.allSettled` | 8 (ruling 8) |
| §3.5 `DiscoverFilters`: `Select` for sort, year (current → 1950), rating (any/5+/6+/7+/8+), language, tv status, Reset link, every change resets page to 1, values parsed on the server and passed as props | 6 |
| §3.5 Navbar "Trending" between brand and Movies | 7 |
| §4 trending list required; recommendations + home trending row optional (catch, `console.warn`, render nothing) | 7, 8 |
| §5 Vitest: every new mapper against a committed fixture; filters push the right URL; tabs fallback when one side is empty; `paths.test.ts` for every new builder | 1–8 (`nextDiscoverHref` and `RelatedTabs` cover the two named client cases) |
| §5 fixtures must not contain the API key | 2, 3, 4 (each recording step ends in the `grep -l "$TMDB_API_KEY" … && echo LEAK` check) |
| §5 behavior harness: filters change the URL and the grid; RelatedTabs switch | 9 (checks 22, 23) |
| §5 pixel harness: new slug `trending`; existing detail baselines re-baselined after reading the diff PNGs | 9 |
| §5 `npm run build` must list every new route | 7 (Step 11) |
| §6 `CLAUDE.md` + `scripts/visual/README.md` updates | 9, 10 |

**Deliberate deviations, all argued in "Rulings" above:** two functions instead of overloads (1); the larger `vote_count.gte` wins (2); `language` → `with_original_language` (3); two year floors and two rating ranges, parser vs Select (4, 5); tab labels "Similar"/"Recommended" with the old wording kept for the single-sided fallback (6); the re-baseline set is wider than the six named slugs because the Navbar link moves every desktop page (7); `RelatedTabs` receives arrays rather than rendered children (8). Ruling 9 answers the brief's explicit question: **`Pagination` does not preserve query params correctly today** — it drops nothing but duplicates `page` whenever `page` is the first query param, and freezes the active page in `useState`; Task 5 fixes both with a test that fails first.

**Not in scope, by ownership:** `/api/search`, `CommandPalette`, `/people`, `KeyCrew`, `getPopularPeople`, `created_by`/`networks` mapping (B); keywords, external ids, galleries, networks, certifications (C); `MediaCard`-as-link, HTTP 404, `lib/params.ts`, `generateMetadata`, `sitemap`/`robots`, recently-viewed, share (D). §5's `people`, `keywords-9715`, `networks-213` slugs and behavior checks 25–37 belong to those plans.

**2. Placeholder scan**

No "TBD", "TODO", "implement later", "similar to Task N", or bare "add error handling" appears. Every code step carries the complete file or the complete replacement block, every test step carries runnable test code, every fixture step carries the exact `curl` plus the leak check and a non-emptiness assertion, and the one place a value is intentionally allowed to be zero (`tv-recommendations-51025.json`) says so and says why. The only instructions that do not carry code are the two "call `mcp__heroui-react__get_component_docs` first" steps, which are mandatory verification of the API the surrounding code was written against, with the three facts to check spelled out.

**3. Type consistency**

`DiscoverQuery` is defined once (Task 1, `lib/types/discover.ts`) and is the single currency across `parseDiscoverQuery` (Task 1) → `paths.movieGenre`/`seriesGenre` (Task 1) → `GenreGridView` (Task 6) → `discoverParams`/`discoverMovies`/`discoverTvShows` (Task 4) → `nextDiscoverHref`/`DiscoverFilters` (Task 6); no task re-declares it. `DiscoverMovieParams`/`DiscoverTvParams` extend it with the three id fields C consumes under exactly the names the shared brief fixes (`keywordId`, `networkId`). The URL keys are `page`, `sort`, `year`, `rating`, `lang`, `status` in `paths.ts`, in `parseDiscoverQuery` and in behavior checks 22/24 — note `rating`/`lang` are the URL spellings of the `minRating`/`language` fields, which is deliberate (spec §3.3 names those query params) and is asserted in `paths.test.ts` and `discoverQuery.test.ts` from both directions. `TrendingType`/`TrendingWindow` are defined once (Task 1) and consumed unchanged by `paths.trending` (Task 1), `getTrendingMedia`/`getTrendingPeople` (Task 2, narrowed to `TrendingMediaType` where person is impossible), `TrendingToggle` and `TrendingView` (Task 7). `PersonSummary` is the pre-existing type from `lib/types/search.ts` — `mapTrendingPerson` produces exactly its five fields and `PersonCard` consumes it unchanged, so no person type is duplicated. `toPage` is imported under the aliases `toMoviePage`/`toTvPage` in `trending.ts`, `recommendations.ts` and `discover.ts` alike. `MediaSummary[]` is what `RelatedSection` passes and `RelatedTabs` accepts; `Paginated<MovieSummary>`/`Paginated<TvShowSummary>` are assignable to `Paginated<MediaSummary>` structurally, the same covariance `MediaGrid` already relies on. `Pagination`'s public prop stays `{ total: number }` in Task 5, so `MediaGrid`, `SearchResults` and `TrendingView` all keep compiling against one signature.
