# Detail Enrichment (Watch Providers, Reviews, Facts, Collections) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add watch providers, reviews, movie/series facts (runtime, tagline, air-date facts) and movie collections to both detail pages, all backed by typed TMDB modules and covered by unit tests and the visual harness.

**Architecture:** Three new focused TMDB modules — `lib/tmdb/providers.ts` (watch providers, region pinned to `US`), `lib/tmdb/reviews.ts` (first page of reviews), `lib/tmdb/collections.ts` (a movie collection and its parts, reusing `mapMovieSummary`) — each with a pure mapper and a getter per media type, following the precedent `credits.ts` and `seasons.ts` already set. `MovieDetails` gets one additive field, `collection: { id, name } | null`, mapped from TMDB's `belongs_to_collection`. UI lives in `features/common/` (`RatingBadge`, `WatchProviders`, `Reviews` — shared by both media types) and `features/movies/` / `features/series/` (`MovieFacts`, `SeriesFacts`, `CollectionGrid` — media-specific, since movies show runtime + collection and series show season/episode counts). `MovieFacts`/`SeriesFacts` read data already fetched for the page (no extra request); `WatchProviders`, `Reviews` and `CollectionGrid` are optional sections behind their own `Suspense` boundary, each fetched independently and rendering nothing on failure or empty data.

**Tech Stack:** Next 16 App Router, React 19, TypeScript 5.9, Tailwind 4, Vitest + RTL, Playwright harness in `scripts/visual/`. No new HeroUI components are introduced by this plan (no `mcp__heroui-react__get_component_docs` lookups are required); every new component reuses plain markup and utility classes already established by `CastRow`/`PersonHero`/`Biography`.

**Spec:** `docs/superpowers/specs/2026-09-11-media-domains-design.md` — section 2 row 4 (Detail enrichment), section 3.2 (`lib/tmdb` providers/reviews/collection, `lib/types/movie.ts` `Collection`, `lib/types/common.ts` `WatchProvider`/`Review`, `features/common/{WatchProviders,Reviews,RatingBadge}`, `features/movies/MovieFacts`), section 4 rows `/movies/[id]` and `/series/[id]` (WatchProviders, Reviews required-vs-optional split), section 7 (tests). Per the shared planning brief, this plan places `WatchProvider`/`WatchProviders`/`Review`/`Collection` in a new `lib/types/enrichment.ts` rather than in `common.ts`/`movie.ts` as spec 3.2 sketches — recorded as a deviation in Self-review, matching the precedent People and Seasons/Episodes already set for module placement.

## Global Constraints

- Branch off `main` (at or after `c2e5b32`, the commit sub-project 3 seasons/episodes merged at): `git checkout -b feat/detail-enrichment main`. Never commit to `main`. Never run `git reset`, `git rebase`, `git commit --amend`, or any other history rewrite on this branch.
- This plan runs in its own git worktree in parallel with sub-projects 5 (search) and 6 (genre browse), merged in order 4 → 5 → 6. Put all new logic in new files. The only existing files this plan touches are: `src/lib/tmdb/types.raw.ts` (additive append + one field added to the existing `RawMovieDetails` interface), `src/lib/types/movie.ts` (one additive field on `MovieDetails`), `src/lib/types/index.ts` (one additive barrel line), `src/lib/tmdb/movies.ts` (one additive field in `mapMovieDetails`), `src/lib/utils.ts` (one additive function, `formatRuntime`), `src/features/movies/MovieDetailsView.tsx` and `src/features/series/SeriesDetailsView.tsx` (new `<Suspense>` blocks and one new synchronous line each; no existing line is reordered or edited), `scripts/visual/shoot.mjs` / `behavior.mjs` / `README.md` / `baseline/*` (additive), `CLAUDE.md` (additive, last task). See "Merge notes" at the end of this plan for the exact insertion points.
- Env var names stay exactly `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY`. `TMBD_BASE_URL`/`TMBD_IMAGE_BASE_URL` are misspelled on purpose; do not "fix" them.
- `MediaType` is `"movie" | "tv"`. Every internal href comes from `src/app/paths.ts`; this plan adds no new paths (`paths.movieDetails`, `paths.seriesDetails` already exist and are reused for `Collection` parts via `MediaCard`).
- Nothing outside `src/lib/tmdb` imports `src/lib/tmdb/types.raw.ts`. Domain types are imported from the barrel `@/lib/types`.
- Component naming: `*Row` horizontal scroller, `*Grid` paginated/plain grid, `*Facts` a small facts block, `*Badge` a small inline indicator. `WatchProviders`/`Reviews`/`RatingBadge`/`MovieFacts`/`SeriesFacts`/`CollectionGrid` all follow this.
- `Heading` only implements `as="h2"`; `h1` and `h3`–`h6` render empty elements and drop their children. Every new section heading in this plan uses `<Heading as="h2">`, never a raw `<h1>`.
- Required vs optional data (spec section 4): movie/series `details` are already required and fetched by `MovieDetailsView`/`SeriesDetailsView`; `MovieFacts`/`SeriesFacts` read that same object synchronously (no new fetch, no `Suspense`, cannot fail independently). Watch providers, reviews and the collection grid are optional: each is fetched in its own `Suspense`-wrapped async component, `.catch()`es its own error, `console.warn`s, and falls back to an empty/absent render — never `notFound()`, never rethrown.
- `PROVIDER_REGION = "US"` is the only region this plan reads from `/watch/providers`; documented as a constant in `lib/tmdb/providers.ts`, not read from an env var or user setting.
- TMDB sometimes returns a review avatar path as `"/https://..."` (a literal TMDB-relative-path prefix glued onto an absolute URL, seen on Gravatar-backed avatars). `reviews.ts`'s mapper strips the leading `/` whenever the remainder starts with `http`, producing either `null`, a normal TMDB-relative path (still starting with `/`, resolved via `profileUrl`), or an absolute URL (used as-is). The UI layer (`Reviews.tsx`) — not the mapper — decides which case it has, by checking the resulting string's prefix.
- `Review.createdAt` is stored as the first 10 characters of TMDB's `created_at` (`"YYYY-MM-DD"`), not the full ISO timestamp, specifically so the existing `formatDate` (which parses a plain `"YYYY-MM-DD"` and returns `null` for anything else, including a full timestamp) can be reused unmodified. This is a deliberate mapping choice, recorded in Self-review, not a workaround left as debt.
- Existing pages stay pixel-identical except the intentional changes this plan adds. `movies-969681-*` and `series-51025-*` are re-baselined in Task 7 for: a new Facts block (both), Reviews (`969681` has 12 real reviews; `51025` has none, so no visible Reviews section there), and a Collection grid (`969681` — *Spider-Man: Brand New Day* — belongs to TMDB collection `531241`, so it gains a `#collection` section too). Watch providers do **not** visibly change either baseline page: confirmed live on 2026-09-12 that neither `movie/969681/watch/providers` nor `tv/51025/watch/providers` has a `US` entry, so the `WatchProviders` section renders nothing on both. A new page, `movies-634649` (*Spider-Man: No Way Home*, same collection, confirmed to have `US` providers data as well as `belongs_to_collection`), is added as a fresh baseline to exercise the Watch Providers section and the "Part of" collection link visually.
- Commit after every task with the message given; trailer on every commit (this replaces any earlier attribution guidance the branch or its planning docs may reference):
  ```
  Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Tasks 6 and 7 also `npm run build`. `npm test` alone starts Vitest in watch mode — always pass `-- --run`. There is no `typecheck` script; use `npx tsc --noEmit`.
- Stage explicit paths only; verify with `git show --stat HEAD`.
- Project path contains a space: always quote `"/Users/moshehaby/Projects/Next JS/watch-wave"`.
- No new npm dependencies. `react-icons` (`FaStar`, already used by `MediaCard.tsx` and `EpisodeCard.tsx`) is the only icon source needed, for `RatingBadge`.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `src/lib/tmdb/types.raw.ts` | + `RawWatchProvider`, `RawWatchProviderRegion`, `RawWatchProviderResponse` | 1 |
| `src/lib/types/enrichment.ts`, `src/lib/types/index.ts` | `WatchProvider`, `WatchProviders`; barrel export | 1 |
| `src/lib/tmdb/providers.ts`, `providers.test.ts` | `mapWatchProviders`, `getMovieProviders`, `getTvShowProviders`, `PROVIDER_REGION` | 1 |
| `src/lib/tmdb/__fixtures__/movie-watch-providers-969681.json`, `tv-watch-providers-51025.json` | recorded (empty-US) providers | 1 |
| `src/lib/tmdb/types.raw.ts` | + `RawReviewAuthorDetails`, `RawReview`, `RawReviewList` | 2 |
| `src/lib/types/enrichment.ts` | + `Review` | 2 |
| `src/lib/tmdb/reviews.ts`, `reviews.test.ts` | `mapReview`, `getMovieReviews`, `getTvShowReviews` | 2 |
| `src/lib/tmdb/__fixtures__/movie-reviews-969681.json`, `tv-reviews-51025.json` | recorded reviews | 2 |
| `src/lib/tmdb/types.raw.ts` | + one field on `RawMovieDetails`, + `RawCollection` | 3 |
| `src/lib/types/movie.ts` | + `MovieDetails.collection` | 3 |
| `src/lib/types/enrichment.ts` | + `Collection` | 3 |
| `src/lib/tmdb/movies.ts`, `movies.test.ts` | `mapMovieDetails` maps `collection` | 3 |
| `src/lib/tmdb/collections.ts`, `collections.test.ts` | `mapCollection`, `getCollection` | 3 |
| `src/lib/tmdb/__fixtures__/movie-details-634649.json`, `collection-531241.json` | recorded details-with-collection and collection | 3 |
| `src/features/common/RatingBadge.tsx`, `RatingBadge.test.tsx` | star + one decimal, hidden when `null` | 4 |
| `src/features/common/WatchProviders.tsx`, `WatchProviders.test.tsx` | Stream/Rent/Buy rows | 4 |
| `src/features/common/Reviews.tsx`, `Reviews.test.tsx` | up to 5 review cards | 4 |
| `src/lib/utils.ts`, `utils.test.ts` | + `formatRuntime` | 5 |
| `src/features/movies/MovieFacts.tsx`, `MovieFacts.test.tsx` | runtime, release, tagline, collection link | 5 |
| `src/features/series/SeriesFacts.tsx`, `SeriesFacts.test.tsx` | season/episode counts, first aired, tagline | 5 |
| `src/features/movies/CollectionGrid.tsx`, `CollectionGrid.test.tsx` | `#collection` grid of parts | 6 |
| `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx` | wire Facts/Providers/Reviews/Collection in | 6 |
| `scripts/visual/shoot.mjs`, `behavior.mjs`, `README.md`, `baseline/*` | + `movies-634649` page, 2 behavior checks, re-baseline | 7 |
| `CLAUDE.md` | docs | 8 |

---

### Task 1: Watch providers — types and `lib/tmdb/providers.ts`

**Files:**
- Modify: `src/lib/tmdb/types.raw.ts`
- Create: `src/lib/types/enrichment.ts`, `src/lib/tmdb/providers.ts`, `src/lib/tmdb/providers.test.ts`, `src/lib/tmdb/__fixtures__/movie-watch-providers-969681.json`, `src/lib/tmdb/__fixtures__/tv-watch-providers-51025.json`

**Interfaces:**
- Consumes: `tmdbFetch` (`@/lib/tmdb/client`).
- Produces:
  ```ts
  // @/lib/types
  export interface WatchProvider { id: number; name: string; logoPath: string | null; priority: number }
  export interface WatchProviders { link: string | null; flatrate: WatchProvider[]; rent: WatchProvider[]; buy: WatchProvider[] }
  // @/lib/tmdb/providers
  export const PROVIDER_REGION = "US";
  export function mapWatchProviders(raw: RawWatchProviderResponse): WatchProviders
  export async function getMovieProviders(id: string | number): Promise<WatchProviders>
  export async function getTvShowProviders(id: string | number): Promise<WatchProviders>
  ```

- [ ] **Step 1: Record fixtures**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/movie/969681/watch/providers?api_key=$TMDB_API_KEY" > $F/movie-watch-providers-969681.json
curl -s "$TMBD_BASE_URL/tv/51025/watch/providers?api_key=$TMDB_API_KEY" > $F/tv-watch-providers-51025.json
grep -l "$TMDB_API_KEY" $F/movie-watch-providers-969681.json $F/tv-watch-providers-51025.json && echo LEAK || echo "fixtures clean"
node -e '
const m=require("./src/lib/tmdb/__fixtures__/movie-watch-providers-969681.json");
const t=require("./src/lib/tmdb/__fixtures__/tv-watch-providers-51025.json");
console.log("movie regions:", Object.keys(m.results)); console.log("tv regions:", Object.keys(t.results));'
```
Expected (confirmed live on 2026-09-12): `movie regions: []` (TMDB returns `{"id":969681,"results":{}}` — no region has data for this title) and `tv regions: [ 'DK', 'IS', 'NO', 'SE' ]` (no `US`). Both fixtures exercise the "region missing" branch of the mapper for real; the "populated region" branch is exercised in Step 4 with a synthetic raw object, since neither fixture has one. If a later re-run of this curl finds a `US` region on either title (TMDB catalogs change), keep the recorded file as-is — the test asserts against whatever was recorded, not a remembered value — and skip the `toBeUndefined()` assertions for that fixture.

- [ ] **Step 2: Add raw types** (append to the end of `src/lib/tmdb/types.raw.ts`, after the existing `RawEpisodeDetails` interface)

```ts

// --- detail-enrichment ---

export interface RawWatchProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority: number;
}

/** One region entry of /{movie|tv}/{id}/watch/providers.results, e.g. results.US. */
export interface RawWatchProviderRegion {
  link: string;
  flatrate?: RawWatchProvider[];
  rent?: RawWatchProvider[];
  buy?: RawWatchProvider[];
}

export interface RawWatchProviderResponse {
  id: number;
  results: Record<string, RawWatchProviderRegion>;
}
```

- [ ] **Step 3: Add domain types**

Create `src/lib/types/enrichment.ts`:
```ts
export interface WatchProvider {
  id: number;
  name: string;
  logoPath: string | null;
  priority: number;
}

export interface WatchProviders {
  link: string | null;
  flatrate: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}
```

`src/lib/types/index.ts` currently reads:
```ts
export * from "./common";
export * from "./movie";
export * from "./series";
export * from "./person";
```
Add one line at the end:
```ts
export * from "./enrichment";
```

- [ ] **Step 4: Write the failing providers test**

`src/lib/tmdb/providers.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import movieProvidersFixture from "./__fixtures__/movie-watch-providers-969681.json";
import tvProvidersFixture from "./__fixtures__/tv-watch-providers-51025.json";
import {
  PROVIDER_REGION, getMovieProviders, getTvShowProviders, mapWatchProviders,
} from "@/lib/tmdb/providers";
import type { RawWatchProviderResponse } from "@/lib/tmdb/types.raw";

const rawMovie = movieProvidersFixture as RawWatchProviderResponse;
const rawTv = tvProvidersFixture as RawWatchProviderResponse;

afterEach(() => vi.unstubAllGlobals());

describe("mapWatchProviders", () => {
  it("returns empty lists and a null link when the region has no data at all", () => {
    expect(rawMovie.results.US).toBeUndefined();
    expect(mapWatchProviders(rawMovie)).toEqual({ link: null, flatrate: [], rent: [], buy: [] });
  });

  it("does the same when the region exists for other countries but not US", () => {
    expect(rawTv.results.US).toBeUndefined();
    expect(Object.keys(rawTv.results).length).toBeGreaterThan(0);
    expect(mapWatchProviders(rawTv)).toEqual({ link: null, flatrate: [], rent: [], buy: [] });
  });

  it("maps a populated US region and sorts each list by display_priority", () => {
    expect(PROVIDER_REGION).toBe("US");
    const raw: RawWatchProviderResponse = {
      id: 1,
      results: {
        US: {
          link: "https://www.themoviedb.org/movie/1/watch",
          flatrate: [
            { provider_id: 8, provider_name: "Netflix", logo_path: "/netflix.jpg", display_priority: 2 },
            { provider_id: 9, provider_name: "Prime Video", logo_path: "/prime.jpg", display_priority: 1 },
          ],
          buy: [
            { provider_id: 2, provider_name: "Apple TV", logo_path: "/apple.jpg", display_priority: 1 },
          ],
        },
      },
    };
    const providers = mapWatchProviders(raw);
    expect(providers.link).toBe("https://www.themoviedb.org/movie/1/watch");
    expect(providers.flatrate.map((p) => p.name)).toEqual(["Prime Video", "Netflix"]);
    expect(providers.buy).toEqual([{ id: 2, name: "Apple TV", logoPath: "/apple.jpg", priority: 1 }]);
    expect(providers.rent).toEqual([]);
  });

  it("tolerates a US region missing one or more of flatrate/rent/buy", () => {
    const raw: RawWatchProviderResponse = {
      id: 1,
      results: { US: { link: "https://example.com/watch" } },
    };
    expect(mapWatchProviders(raw)).toEqual({
      link: "https://example.com/watch", flatrate: [], rent: [], buy: [],
    });
  });
});

describe("getters", () => {
  it("getMovieProviders hits /movie/:id/watch/providers", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawMovie });
    vi.stubGlobal("fetch", fetchMock);
    const providers = await getMovieProviders(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/watch/providers");
    expect(providers).toEqual({ link: null, flatrate: [], rent: [], buy: [] });
  });

  it("getTvShowProviders hits /tv/:id/watch/providers and accepts a string id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawTv });
    vi.stubGlobal("fetch", fetchMock);
    await getTvShowProviders("51025");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/watch/providers");
  });
});
```

- [ ] **Step 5: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/providers.test.ts`
Expected: FAIL, cannot resolve `@/lib/tmdb/providers`.

- [ ] **Step 6: Implement `providers.ts`**

```ts
import { tmdbFetch } from "./client";
import type { RawWatchProvider, RawWatchProviderResponse } from "./types.raw";
import type { WatchProvider, WatchProviders } from "@/lib/types";

/** TMDB's watch-providers response is keyed by region; this app only reads US. */
export const PROVIDER_REGION = "US";

const EMPTY_PROVIDERS: WatchProviders = { link: null, flatrate: [], rent: [], buy: [] };

function mapProvider(raw: RawWatchProvider): WatchProvider {
  return {
    id: raw.provider_id,
    name: raw.provider_name,
    logoPath: raw.logo_path,
    priority: raw.display_priority,
  };
}

function mapProviderList(raw: RawWatchProvider[] | undefined): WatchProvider[] {
  return (raw ?? []).map(mapProvider).sort((a, b) => a.priority - b.priority);
}

export function mapWatchProviders(raw: RawWatchProviderResponse): WatchProviders {
  const region = raw.results[PROVIDER_REGION];
  if (!region) return EMPTY_PROVIDERS;

  return {
    link: region.link ?? null,
    flatrate: mapProviderList(region.flatrate),
    rent: mapProviderList(region.rent),
    buy: mapProviderList(region.buy),
  };
}

export async function getMovieProviders(id: string | number): Promise<WatchProviders> {
  return mapWatchProviders(await tmdbFetch<RawWatchProviderResponse>(`/movie/${id}/watch/providers`));
}

export async function getTvShowProviders(id: string | number): Promise<WatchProviders> {
  return mapWatchProviders(await tmdbFetch<RawWatchProviderResponse>(`/tv/${id}/watch/providers`));
}
```

- [ ] **Step 7: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/lib/tmdb/types.raw.ts src/lib/types/enrichment.ts src/lib/types/index.ts src/lib/tmdb/providers.ts src/lib/tmdb/providers.test.ts src/lib/tmdb/__fixtures__/movie-watch-providers-969681.json src/lib/tmdb/__fixtures__/tv-watch-providers-51025.json
git commit -m "feat(tmdb): watch providers pinned to the US region"
```

---

### Task 2: Reviews — types and `lib/tmdb/reviews.ts`

**Files:**
- Modify: `src/lib/tmdb/types.raw.ts`, `src/lib/types/enrichment.ts`
- Create: `src/lib/tmdb/reviews.ts`, `src/lib/tmdb/reviews.test.ts`, `src/lib/tmdb/__fixtures__/movie-reviews-969681.json`, `src/lib/tmdb/__fixtures__/tv-reviews-51025.json`

**Interfaces:**
- Consumes: `tmdbFetch` (`@/lib/tmdb/client`).
- Produces:
  ```ts
  // @/lib/types
  export interface Review { id: string; author: string; avatarPath: string | null; rating: number | null; content: string; createdAt: string; url: string }
  // @/lib/tmdb/reviews
  export function mapReview(raw: RawReview): Review
  export async function getMovieReviews(id: string | number): Promise<Review[]>
  export async function getTvShowReviews(id: string | number): Promise<Review[]>
  ```

- [ ] **Step 1: Record fixtures**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/movie/969681/reviews?api_key=$TMDB_API_KEY&page=1" > $F/movie-reviews-969681.json
curl -s "$TMBD_BASE_URL/tv/51025/reviews?api_key=$TMDB_API_KEY&page=1" > $F/tv-reviews-51025.json
grep -l "$TMDB_API_KEY" $F/movie-reviews-969681.json $F/tv-reviews-51025.json && echo LEAK || echo "fixtures clean"
node -e '
const m=require("./src/lib/tmdb/__fixtures__/movie-reviews-969681.json");
const t=require("./src/lib/tmdb/__fixtures__/tv-reviews-51025.json");
console.log("movie reviews:", m.results.length, "| tv reviews:", t.results.length);
console.log("sample:", JSON.stringify(m.results[0].author_details));'
```
Expected (confirmed live on 2026-09-12): `movie reviews: 12` (or nearby — review counts grow over time; the tests below assert shape, not an exact count) and `tv reviews: 0` (Paradise Hotel has none, exercising the empty-list branch against real data). No review in the recorded movie fixture has an avatar path prefixed `/http`, so that branch is covered with a synthetic value in Step 3's test, same as the "populated region" case in Task 1.

- [ ] **Step 2: Add raw types** (append to `src/lib/tmdb/types.raw.ts`, directly after the `RawWatchProviderResponse` interface added in Task 1)

```ts

export interface RawReviewAuthorDetails {
  name: string;
  username: string;
  avatar_path: string | null;
  rating: number | null;
}

/** One entry of /{movie|tv}/{id}/reviews.results. */
export interface RawReview {
  id: string;
  author: string;
  author_details: RawReviewAuthorDetails;
  content: string;
  created_at: string;
  updated_at: string;
  url: string;
}

export interface RawReviewList {
  id: number;
  page: number;
  results: RawReview[];
  total_pages: number;
  total_results: number;
}
```

- [ ] **Step 3: Add the domain type** (append to `src/lib/types/enrichment.ts`)

```ts
export interface Review {
  id: string;
  author: string;
  avatarPath: string | null;
  rating: number | null;
  content: string;
  createdAt: string;
  url: string;
}
```

- [ ] **Step 4: Write the failing reviews test**

`src/lib/tmdb/reviews.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import movieReviewsFixture from "./__fixtures__/movie-reviews-969681.json";
import tvReviewsFixture from "./__fixtures__/tv-reviews-51025.json";
import { getMovieReviews, getTvShowReviews, mapReview } from "@/lib/tmdb/reviews";
import type { RawReview, RawReviewList } from "@/lib/tmdb/types.raw";

const rawMovieReviews = movieReviewsFixture as RawReviewList;
const rawTvReviews = tvReviewsFixture as RawReviewList;

afterEach(() => vi.unstubAllGlobals());

describe("mapReview", () => {
  it("maps snake_case fields, using the date-only prefix of created_at", () => {
    const raw = rawMovieReviews.results[0];
    const review = mapReview(raw);
    expect(review).toEqual({
      id: raw.id,
      author: raw.author,
      avatarPath: raw.author_details.avatar_path,
      rating: raw.author_details.rating,
      content: raw.content,
      createdAt: raw.created_at.slice(0, 10),
      url: raw.url,
    });
    expect(review.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("maps a missing rating to null", () => {
    const raw: RawReview = { ...rawMovieReviews.results[0], author_details: { ...rawMovieReviews.results[0].author_details, rating: null } };
    expect(mapReview(raw).rating).toBeNull();
  });

  it("strips the leading slash from a TMDB-mangled absolute avatar URL", () => {
    const raw: RawReview = {
      ...rawMovieReviews.results[0],
      author_details: {
        ...rawMovieReviews.results[0].author_details,
        avatar_path: "/https://secure.gravatar.com/avatar/abc.jpg",
      },
    };
    expect(mapReview(raw).avatarPath).toBe("https://secure.gravatar.com/avatar/abc.jpg");
  });

  it("keeps a normal TMDB-relative avatar path untouched", () => {
    const raw: RawReview = {
      ...rawMovieReviews.results[0],
      author_details: { ...rawMovieReviews.results[0].author_details, avatar_path: "/abc.jpg" },
    };
    expect(mapReview(raw).avatarPath).toBe("/abc.jpg");
  });

  it("maps a null avatar to null", () => {
    const raw: RawReview = {
      ...rawMovieReviews.results[0],
      author_details: { ...rawMovieReviews.results[0].author_details, avatar_path: null },
    };
    expect(mapReview(raw).avatarPath).toBeNull();
  });
});

describe("getters", () => {
  it("getMovieReviews hits /movie/:id/reviews?page=1 and maps every result", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawMovieReviews });
    vi.stubGlobal("fetch", fetchMock);
    const reviews = await getMovieReviews(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/reviews");
    expect(String(fetchMock.mock.calls[0][0])).toContain("page=1");
    expect(reviews).toHaveLength(rawMovieReviews.results.length);
  });

  it("getTvShowReviews hits /tv/:id/reviews and returns an empty array when TMDB has none", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawTvReviews });
    vi.stubGlobal("fetch", fetchMock);
    const reviews = await getTvShowReviews("51025");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/reviews");
    expect(reviews).toEqual([]);
  });
});
```

- [ ] **Step 5: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/reviews.test.ts`
Expected: FAIL, cannot resolve `@/lib/tmdb/reviews`.

- [ ] **Step 6: Implement `reviews.ts`**

```ts
import { tmdbFetch } from "./client";
import type { RawReview, RawReviewList } from "./types.raw";
import type { Review } from "@/lib/types";

/** TMDB occasionally glues an absolute avatar URL onto its own path prefix, e.g. "/https://secure.gravatar.com/...". Strip the leading slash in that case only. */
function mapAvatarPath(raw: string | null): string | null {
  if (!raw) return null;
  return raw.startsWith("/http") ? raw.slice(1) : raw;
}

export function mapReview(raw: RawReview): Review {
  return {
    id: raw.id,
    author: raw.author,
    avatarPath: mapAvatarPath(raw.author_details.avatar_path),
    rating: raw.author_details.rating ?? null,
    // Store the date-only prefix so the domain field can go straight through
    // the existing formatDate(), which rejects a full ISO timestamp.
    createdAt: raw.created_at ? raw.created_at.slice(0, 10) : "",
    content: raw.content,
    url: raw.url,
  };
}

export async function getMovieReviews(id: string | number): Promise<Review[]> {
  const raw = await tmdbFetch<RawReviewList>(`/movie/${id}/reviews`, { page: 1 });
  return raw.results.map(mapReview);
}

export async function getTvShowReviews(id: string | number): Promise<Review[]> {
  const raw = await tmdbFetch<RawReviewList>(`/tv/${id}/reviews`, { page: 1 });
  return raw.results.map(mapReview);
}
```

- [ ] **Step 7: Run tests, lint, tsc; commit**

```bash
git add src/lib/tmdb/types.raw.ts src/lib/types/enrichment.ts src/lib/tmdb/reviews.ts src/lib/tmdb/reviews.test.ts src/lib/tmdb/__fixtures__/movie-reviews-969681.json src/lib/tmdb/__fixtures__/tv-reviews-51025.json
git commit -m "feat(tmdb): first page of reviews for movies and series"
```

---

### Task 3: Movie `collection` field and `lib/tmdb/collections.ts`

**Files:**
- Modify: `src/lib/tmdb/types.raw.ts`, `src/lib/types/movie.ts`, `src/lib/types/enrichment.ts`, `src/lib/tmdb/movies.ts`, `src/lib/tmdb/movies.test.ts`
- Create: `src/lib/tmdb/collections.ts`, `src/lib/tmdb/collections.test.ts`, `src/lib/tmdb/__fixtures__/movie-details-634649.json`, `src/lib/tmdb/__fixtures__/collection-531241.json`

**Interfaces:**
- Consumes: `tmdbFetch`, `getMovieGenreMap` (`@/lib/tmdb/genres`), `mapMovieSummary` (`@/lib/tmdb/movies`).
- Produces:
  ```ts
  // @/lib/types
  export interface Collection { id: number; name: string; overview: string; posterPath: string | null; backdropPath: string | null; parts: MovieSummary[] }
  // MovieDetails additive field:
  collection: { id: number; name: string } | null
  // @/lib/tmdb/collections
  export function mapCollection(raw: RawCollection, genres: GenreMap): Collection
  export async function getCollection(id: string | number): Promise<Collection>
  ```

- [ ] **Step 1: Record fixtures**

`movie/634649` (*Spider-Man: No Way Home*) is queried live first to confirm it still has `belongs_to_collection` and to read off the collection id, which drives the second fixture:
```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/movie/634649?api_key=$TMDB_API_KEY&language=en-US" > $F/movie-details-634649.json
node -e 'const d=require("./src/lib/tmdb/__fixtures__/movie-details-634649.json"); console.log(d.title, JSON.stringify(d.belongs_to_collection));'
```
Expected (confirmed live on 2026-09-12): `Spider-Man: No Way Home {"id":531241,"name":"Spider-Man (MCU) Collection", ...}`. **If `belongs_to_collection` is `null` or missing when you run this** (TMDB data can change), pick another well-known franchise movie, delete `movie-details-634649.json`, redo this curl with the new id, and replace every occurrence of `634649` and the resulting collection id in this plan (Step 4's test fixture import, Task 6's harness page, Task 7's behavior check 14) consistently — do not proceed with a stale id.

```bash
curl -s "$TMBD_BASE_URL/collection/531241?api_key=$TMDB_API_KEY&language=en-US" > $F/collection-531241.json
grep -l "$TMDB_API_KEY" $F/movie-details-634649.json $F/collection-531241.json && echo LEAK || echo "fixtures clean"
node -e '
const c=require("./src/lib/tmdb/__fixtures__/collection-531241.json");
console.log(c.name, "parts:", c.parts.length);
console.log(c.parts.map(p=>({id:p.id,title:p.title,release_date:p.release_date})));'
```
Expected: `Spider-Man (MCU) Collection parts: 4` (or more, if TMDB has added a title since), with `Spider-Man: Homecoming` (2017), `Far From Home` (2019), `No Way Home` (2021) and `Brand New Day` (2026, TMDB id `969681` — the app's own baseline movie) among the parts, confirming `969681` is itself in this collection and will also gain a `CollectionGrid` section when re-baselined in Task 7.

- [ ] **Step 2: Add raw types**

Add one field to the existing `RawMovieDetails` interface in `src/lib/tmdb/types.raw.ts`. It currently reads:
```ts
export interface RawMovieDetails extends Omit<RawMovieSummary, "genre_ids"> {
  genres: RawGenre[];
  original_title: string;
  homepage: string | null;
  production_companies: RawProductionCompany[];
  runtime: number | null;
  tagline: string | null;
}
```
Change it to:
```ts
export interface RawMovieDetails extends Omit<RawMovieSummary, "genre_ids"> {
  genres: RawGenre[];
  original_title: string;
  homepage: string | null;
  production_companies: RawProductionCompany[];
  runtime: number | null;
  tagline: string | null;
  belongs_to_collection?: { id: number; name: string } | null;
}
```

Then append a new interface directly after the `RawReviewList` interface added in Task 2:
```ts

/** GET /collection/{id}. `parts` share RawMovieSummary's shape (title, poster_path, etc.); extra fields TMDB includes there are ignored. */
export interface RawCollection {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  parts: RawMovieSummary[];
}
```

- [ ] **Step 3: Add domain types**

`src/lib/types/movie.ts` currently reads:
```ts
export interface MovieDetails extends MovieSummary {
  originalTitle: string;
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  runtime: number | null;
  tagline: string | null;
}
```
Change it to:
```ts
export interface MovieDetails extends MovieSummary {
  originalTitle: string;
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  runtime: number | null;
  tagline: string | null;
  collection: { id: number; name: string } | null;
}
```

Append to `src/lib/types/enrichment.ts` (needs `MovieSummary`, so add the import at the top of the file):
```ts
import type { MovieSummary } from "./movie";
```
```ts
export interface Collection {
  id: number;
  name: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  parts: MovieSummary[];
}
```

- [ ] **Step 4: Extend the failing movies test, and write the failing collections test**

Append to `src/lib/tmdb/movies.test.ts` (add the new fixture import at the top alongside the existing ones, and a new `it` inside the existing `describe("mapMovieDetails", ...)` block plus one after it):
```ts
import detailsWithCollection from "./__fixtures__/movie-details-634649.json";
```
```ts
  it("maps a present belongs_to_collection to a lightweight id/name ref", () => {
    const rawWithCollection = detailsWithCollection as RawMovieDetails;
    expect(rawWithCollection.belongs_to_collection?.id).toBe(531241);
    expect(mapMovieDetails(rawWithCollection).collection).toEqual({
      id: 531241,
      name: rawWithCollection.belongs_to_collection?.name,
    });
  });
```
(This `it` goes inside the existing `describe("mapMovieDetails", ...)` block, after the existing `it("maps details including companies, runtime and genre names", ...)`.) Then, as a new top-level `it` after that `describe` block closes:
```ts

describe("mapMovieDetails collection edge case", () => {
  it("maps a missing belongs_to_collection to null", () => {
    const raw: RawMovieDetails = { ...rawDetails, belongs_to_collection: null };
    expect(mapMovieDetails(raw).collection).toBeNull();
  });
});
```

`src/lib/tmdb/collections.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import collectionFixture from "./__fixtures__/collection-531241.json";
import movieGenres from "./__fixtures__/genres-movie.json";
import { getCollection, mapCollection } from "@/lib/tmdb/collections";
import type { RawCollection, RawMovieSummary } from "@/lib/tmdb/types.raw";

const rawCollection = collectionFixture as RawCollection;
const genreMap = new Map<number, string>(movieGenres.genres.map((g) => [g.id, g.name]));

afterEach(() => vi.unstubAllGlobals());

describe("mapCollection", () => {
  it("maps top-level fields and every part through mapMovieSummary", () => {
    const collection = mapCollection(rawCollection, genreMap);
    expect(collection.id).toBe(rawCollection.id);
    expect(collection.name).toBe(rawCollection.name);
    expect(collection.overview).toBe(rawCollection.overview);
    expect(collection.posterPath).toBe(rawCollection.poster_path);
    expect(collection.backdropPath).toBe(rawCollection.backdrop_path);
    expect(collection.parts).toHaveLength(rawCollection.parts.length);
    for (const part of collection.parts) expect(part.mediaType).toBe("movie");
  });

  it("sorts parts by releaseDate ascending regardless of input order", () => {
    const shuffled: RawCollection = { ...rawCollection, parts: [...rawCollection.parts].reverse() };
    const collection = mapCollection(shuffled, genreMap);
    const dates = collection.parts.map((p) => p.releaseDate);
    expect(dates).toEqual([...dates].sort((a, b) => a.localeCompare(b)));
  });

  it("resolves genre names through the given genre map", () => {
    const withGenre: RawMovieSummary = { ...rawCollection.parts[0], genre_ids: [28] };
    const raw: RawCollection = { ...rawCollection, parts: [withGenre] };
    expect(mapCollection(raw, genreMap).parts[0].genres).toEqual([genreMap.get(28)]);
  });
});

describe("getCollection", () => {
  it("fetches the genre map and the collection, in that order of independence", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const body = url.includes("/genre/movie/list") ? movieGenres : rawCollection;
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal("fetch", fetchMock);
    const collection = await getCollection(531241);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/collection/531241"))).toBe(true);
    expect(collection.parts).toHaveLength(rawCollection.parts.length);
  });
});
```

- [ ] **Step 5: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/movies.test.ts src/lib/tmdb/collections.test.ts`
Expected: FAIL — `mapMovieDetails(...).collection` is `undefined` and `@/lib/tmdb/collections` does not resolve.

- [ ] **Step 6: Implement the `mapMovieDetails` edit and `collections.ts`**

In `src/lib/tmdb/movies.ts`, `mapMovieDetails` currently ends:
```ts
    runtime: raw.runtime,
    tagline: raw.tagline,
  };
}
```
Change it to:
```ts
    runtime: raw.runtime,
    tagline: raw.tagline,
    collection: raw.belongs_to_collection
      ? { id: raw.belongs_to_collection.id, name: raw.belongs_to_collection.name }
      : null,
  };
}
```

`src/lib/tmdb/collections.ts`:
```ts
import { tmdbFetch } from "./client";
import { getMovieGenreMap, type GenreMap } from "./genres";
import { mapMovieSummary } from "./movies";
import type { RawCollection } from "./types.raw";
import type { Collection } from "@/lib/types";

export function mapCollection(raw: RawCollection, genres: GenreMap): Collection {
  const parts = raw.parts
    .map((p) => mapMovieSummary(p, genres))
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));

  return {
    id: raw.id,
    name: raw.name,
    overview: raw.overview,
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    parts,
  };
}

export async function getCollection(id: string | number): Promise<Collection> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawCollection>(`/collection/${id}`),
  ]);
  return mapCollection(raw, genres);
}
```

- [ ] **Step 7: Run tests, lint, tsc; commit**

```bash
git add src/lib/tmdb/types.raw.ts src/lib/types/movie.ts src/lib/types/enrichment.ts src/lib/tmdb/movies.ts src/lib/tmdb/movies.test.ts src/lib/tmdb/collections.ts src/lib/tmdb/collections.test.ts src/lib/tmdb/__fixtures__/movie-details-634649.json src/lib/tmdb/__fixtures__/collection-531241.json
git commit -m "feat(tmdb): movie collection field and collection() lookup"
```

---

### Task 4: `RatingBadge`, `WatchProviders`, `Reviews`

**Files:**
- Create: `src/features/common/RatingBadge.tsx`, `RatingBadge.test.tsx`, `src/features/common/WatchProviders.tsx`, `WatchProviders.test.tsx`, `src/features/common/Reviews.tsx`, `Reviews.test.tsx`

**Interfaces:**
- Consumes: `WatchProviders`/`WatchProvider`/`Review` (`@/lib/types`), `logoUrl`/`profileUrl` (`@/lib/tmdb/images`), `formatDate`/`initials` (`@/lib/utils`), `Heading` (`@/components/Heading`), `Biography` (`@/features/people/Biography`).
- Produces:
  ```tsx
  <RatingBadge rating={number | null} />                 // renders nothing when null
  <WatchProviders providers={WatchProviders} />           // server; renders nothing when flatrate/rent/buy are all empty
  <Reviews reviews={Review[]} />                          // server; renders nothing when empty; caps at 5
  ```

- [ ] **Step 1: Write the failing tests**

`src/features/common/RatingBadge.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import RatingBadge from "@/features/common/RatingBadge";

describe("RatingBadge", () => {
  it("renders nothing for a null rating", () => {
    const { container } = render(<RatingBadge rating={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the rating to one decimal", () => {
    render(<RatingBadge rating={8} />);
    expect(screen.getByText("8.0")).toBeInTheDocument();
  });

  it("rounds an already-precise rating to one decimal", () => {
    render(<RatingBadge rating={7.456} />);
    expect(screen.getByText("7.5")).toBeInTheDocument();
  });
});
```

`src/features/common/WatchProviders.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import WatchProviders from "@/features/common/WatchProviders";
import type { WatchProvider, WatchProviders as WatchProvidersData } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const provider = (over: Partial<WatchProvider> = {}): WatchProvider => ({
  id: 8, name: "Netflix", logoPath: "/netflix.jpg", priority: 1, ...over,
});

describe("WatchProviders", () => {
  it("renders nothing when every list is empty", () => {
    const empty: WatchProvidersData = { link: null, flatrate: [], rent: [], buy: [] };
    const { container } = render(<WatchProviders providers={empty} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a heading and one link per non-empty row, wrapping that row's logos", () => {
    render(
      <WatchProviders
        providers={{
          link: "https://www.themoviedb.org/movie/969681/watch",
          flatrate: [provider({ id: 8, name: "Netflix" })],
          rent: [provider({ id: 2, name: "Apple TV", logoPath: "/apple.jpg" })],
          buy: [],
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Where to watch" })).toBeInTheDocument();
    expect(screen.getByText("Stream")).toBeInTheDocument();
    expect(screen.getByText("Rent")).toBeInTheDocument();
    expect(screen.queryByText("Buy")).not.toBeInTheDocument();

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "https://www.themoviedb.org/movie/969681/watch");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link).toHaveAttribute("target", "_blank");
    }
    expect(screen.getByRole("img", { name: "Netflix" })).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/w92/netflix.jpg",
    );
  });

  it("renders logos without a link wrapper when the region has no link", () => {
    render(
      <WatchProviders providers={{ link: null, flatrate: [provider({})], rent: [], buy: [] }} />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Netflix" })).toBeInTheDocument();
  });
});
```

`src/features/common/Reviews.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Reviews from "@/features/common/Reviews";
import type { Review } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const review = (over: Partial<Review> = {}): Review => ({
  id: "1", author: "Jane Doe", avatarPath: null, rating: 8,
  content: "Great movie.", createdAt: "2021-12-24", url: "https://example.com/r/1",
  ...over,
});

describe("Reviews", () => {
  it("renders nothing when there are no reviews", () => {
    const { container } = render(<Reviews reviews={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a card with author, rating, formatted date and content", () => {
    render(<Reviews reviews={[review({})]} />);
    expect(screen.getByRole("heading", { name: "Reviews" })).toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("8.0")).toBeInTheDocument();
    expect(screen.getByText("December 24, 2021")).toBeInTheDocument();
    expect(screen.getByText("Great movie.")).toBeInTheDocument();
  });

  it("caps the list at 5 even when more are given", () => {
    const many = Array.from({ length: 7 }, (_, i) => review({ id: String(i), author: `Author ${i}` }));
    render(<Reviews reviews={many} />);
    expect(screen.getAllByText(/^Author \d$/)).toHaveLength(5);
  });

  it("shows initials without an avatar, and an image with one", () => {
    render(
      <Reviews reviews={[
        review({ id: "1", author: "Jane Doe", avatarPath: null }),
        review({ id: "2", author: "John Roe", avatarPath: "/a.jpg" }),
      ]} />,
    );
    expect(screen.getByText("JD")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "John Roe" })).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/w185/a.jpg",
    );
  });

  it("uses an absolute avatar URL directly, without routing it through the TMDB image base", () => {
    render(
      <Reviews reviews={[review({ author: "Gravatar User", avatarPath: "https://secure.gravatar.com/avatar/x.jpg" })]} />,
    );
    expect(screen.getByRole("img", { name: "Gravatar User" })).toHaveAttribute(
      "src", "https://secure.gravatar.com/avatar/x.jpg",
    );
  });

  it("hides the rating badge when a review has no rating", () => {
    render(<Reviews reviews={[review({ rating: null })]} />);
    expect(screen.queryByText(/^\d\.\d$/)).not.toBeInTheDocument();
  });

  it("expands long content through a Read more toggle", () => {
    const long = "a".repeat(700);
    render(<Reviews reviews={[review({ content: long })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Read more" }));
    expect(screen.getByText(long)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/common/RatingBadge.test.tsx src/features/common/WatchProviders.test.tsx src/features/common/Reviews.test.tsx`
Expected: FAIL, none of the three modules resolve.

- [ ] **Step 3: Implement `RatingBadge.tsx`**

```tsx
import React from "react";
import { FaStar } from "react-icons/fa6";

function RatingBadge({ rating }: { rating: number | null }) {
  if (rating === null) return null;

  return (
    <span className="flex items-center gap-1 text-xs text-white/60">
      <FaStar className="text-yellow-500" size="14" />
      {rating.toFixed(1)}
    </span>
  );
}

export default RatingBadge;
```

- [ ] **Step 4: Implement `WatchProviders.tsx`**

```tsx
import React from "react";
import Image from "next/image";
import Heading from "@/components/Heading";
import { logoUrl } from "@/lib/tmdb/images";
import type { WatchProvider, WatchProviders as WatchProvidersData } from "@/lib/types";

function ProviderLogos({ providers }: { providers: WatchProvider[] }) {
  return (
    <ul className="flex flex-wrap gap-3">
      {providers.map((provider) => {
        const src = logoUrl(provider.logoPath, "w92");
        return (
          <li
            key={provider.id}
            className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-[#27272a]"
          >
            {src && (
              <Image
                width={48}
                height={48}
                alt={provider.name}
                title={provider.name}
                className="h-full w-full object-cover"
                src={src}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ProviderRow({
  label, providers, link,
}: {
  label: string;
  providers: WatchProvider[];
  link: string | null;
}) {
  if (providers.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <span className="w-16 shrink-0 text-sm text-white/60">{label}</span>
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer">
          <ProviderLogos providers={providers} />
        </a>
      ) : (
        <ProviderLogos providers={providers} />
      )}
    </div>
  );
}

function WatchProviders({ providers }: { providers: WatchProvidersData }) {
  const { link, flatrate, rent, buy } = providers;
  if (flatrate.length === 0 && rent.length === 0 && buy.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Where to watch</Heading>
      <div className="flex flex-col gap-3">
        <ProviderRow label="Stream" providers={flatrate} link={link} />
        <ProviderRow label="Rent" providers={rent} link={link} />
        <ProviderRow label="Buy" providers={buy} link={link} />
      </div>
    </section>
  );
}

export default WatchProviders;
```

- [ ] **Step 5: Implement `Reviews.tsx`**

```tsx
import React from "react";
import Image from "next/image";
import Heading from "@/components/Heading";
import Biography from "@/features/people/Biography";
import RatingBadge from "@/features/common/RatingBadge";
import { profileUrl } from "@/lib/tmdb/images";
import { formatDate, initials } from "@/lib/utils";
import type { Review } from "@/lib/types";

const REVIEW_LIMIT = 5;
const REVIEW_CONTENT_LIMIT = 500;

/** avatarPath is either null, a TMDB-relative path, or (after reviews.ts's mapping) an absolute URL — decide which here, at the point that builds an <img src>. */
function reviewAvatarSrc(avatarPath: string | null): string | null {
  if (!avatarPath) return null;
  return avatarPath.startsWith("http") ? avatarPath : profileUrl(avatarPath, "w185");
}

function ReviewCard({ review }: { review: Review }) {
  const src = reviewAvatarSrc(review.avatarPath);
  const date = formatDate(review.createdAt);

  return (
    <div className="flex flex-col gap-3 rounded-[14px] bg-[#27272a]/40 p-4">
      <div className="flex items-center gap-3">
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[#27272a]">
          {src ? (
            <Image fill sizes="40px" alt={review.author} className="object-cover" src={src} />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-sm font-semibold text-white/50">
              {initials(review.author)}
            </span>
          )}
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-medium text-white/90">{review.author}</span>
          {date && <span className="text-xs text-white/50">{date}</span>}
        </div>
        <RatingBadge rating={review.rating} />
      </div>
      <Biography text={review.content} limit={REVIEW_CONTENT_LIMIT} />
    </div>
  );
}

function Reviews({ reviews }: { reviews: Review[] }) {
  if (reviews.length === 0) return null;
  const visible = reviews.slice(0, REVIEW_LIMIT);

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Reviews</Heading>
      <ul className="flex flex-col gap-4">
        {visible.map((review) => (
          <li key={review.id}>
            <ReviewCard review={review} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default Reviews;
```

- [ ] **Step 6: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/features/common/RatingBadge.tsx src/features/common/RatingBadge.test.tsx src/features/common/WatchProviders.tsx src/features/common/WatchProviders.test.tsx src/features/common/Reviews.tsx src/features/common/Reviews.test.tsx
git commit -m "feat(common): rating badge, watch providers and reviews sections"
```

---

### Task 5: `formatRuntime`, `MovieFacts`, `SeriesFacts`

**Files:**
- Modify: `src/lib/utils.ts`, `src/lib/utils.test.ts`
- Create: `src/features/movies/MovieFacts.tsx`, `MovieFacts.test.tsx`, `src/features/series/SeriesFacts.tsx`, `SeriesFacts.test.tsx`

**Interfaces:**
- Consumes: `MovieDetails`/`TvShowDetails` (`@/lib/types`), `formatDate`/`formatRuntime` (`@/lib/utils`).
- Produces:
  ```ts
  // @/lib/utils
  export function formatRuntime(minutes: number | null | undefined): string | null   // 139 -> "2h 19m"
  ```
  ```tsx
  <MovieFacts movie={MovieDetails} />    // server; renders nothing when there is no runtime, release date, tagline or collection
  <SeriesFacts show={TvShowDetails} />   // server
  ```

- [ ] **Step 1: Write the failing `formatRuntime` test** (append to `src/lib/utils.test.ts`; add `formatRuntime` to the existing import line)

`src/lib/utils.test.ts`'s import line currently reads:
```ts
import { formatDate, initials, listTitle } from "@/lib/utils";
```
Change it to:
```ts
import { formatDate, formatRuntime, initials, listTitle } from "@/lib/utils";
```
Append at the end of the file:
```ts

describe("formatRuntime", () => {
  it("formats hours and minutes", () => {
    expect(formatRuntime(139)).toBe("2h 19m");
  });
  it("omits the hours when under 60 minutes", () => {
    expect(formatRuntime(45)).toBe("45m");
  });
  it("omits the minutes when they are exactly zero", () => {
    expect(formatRuntime(120)).toBe("2h");
  });
  it("returns null for null, undefined, zero or negative input", () => {
    expect(formatRuntime(null)).toBeNull();
    expect(formatRuntime(undefined)).toBeNull();
    expect(formatRuntime(0)).toBeNull();
    expect(formatRuntime(-5)).toBeNull();
  });
});
```

- [ ] **Step 2: Write the failing `MovieFacts` and `SeriesFacts` tests**

`src/features/movies/MovieFacts.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import MovieFacts from "@/features/movies/MovieFacts";
import type { MovieDetails } from "@/lib/types";

const movie = (over: Partial<MovieDetails> = {}): MovieDetails => ({
  mediaType: "movie", id: 634649, title: "Spider-Man: No Way Home", overview: "", posterPath: null,
  backdropPath: null, releaseDate: "2021-12-15", rating: 8, genres: [], originalTitle: "Spider-Man: No Way Home",
  homepage: null, productionCompanies: [], runtime: 148, tagline: "The Multiverse unleashed.",
  collection: { id: 531241, name: "Spider-Man (MCU) Collection" }, ...over,
});

describe("MovieFacts", () => {
  it("renders nothing when there is no runtime, release date, tagline or collection", () => {
    const { container } = render(
      <MovieFacts movie={movie({ runtime: null, releaseDate: "", tagline: null, collection: null })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the release date, formatted runtime and tagline", () => {
    render(<MovieFacts movie={movie({})} />);
    expect(screen.getByText("December 15, 2021")).toBeInTheDocument();
    expect(screen.getByText("2h 28m")).toBeInTheDocument();
    expect(screen.getByText("The Multiverse unleashed.")).toBeInTheDocument();
  });

  it("links to #collection with the collection's name when present", () => {
    render(<MovieFacts movie={movie({})} />);
    const link = screen.getByRole("link", { name: "Part of Spider-Man (MCU) Collection" });
    expect(link).toHaveAttribute("href", "#collection");
  });

  it("omits the Part of link when there is no collection", () => {
    render(<MovieFacts movie={movie({ collection: null })} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
```

`src/features/series/SeriesFacts.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import SeriesFacts from "@/features/series/SeriesFacts";
import type { TvShowDetails } from "@/lib/types";

const show = (over: Partial<TvShowDetails> = {}): TvShowDetails => ({
  mediaType: "tv", id: 51025, title: "Paradise Hotel", overview: "", posterPath: null, backdropPath: null,
  releaseDate: "2005-09-14", rating: 6, genres: [], originalTitle: "Paradise Hotel", homepage: null,
  productionCompanies: [], seasons: [], numberOfEpisodes: 992, numberOfSeasons: 22, tagline: "", ...over,
});

describe("SeriesFacts", () => {
  it("shows season and episode counts and the first-aired date", () => {
    render(<SeriesFacts show={show({})} />);
    expect(screen.getByText("22 seasons · 992 episodes")).toBeInTheDocument();
    expect(screen.getByText("First aired September 14, 2005")).toBeInTheDocument();
  });

  it("uses singular units for a one-season, one-episode show", () => {
    render(<SeriesFacts show={show({ numberOfSeasons: 1, numberOfEpisodes: 1 })} />);
    expect(screen.getByText("1 season · 1 episode")).toBeInTheDocument();
  });

  it("shows the tagline when present", () => {
    render(<SeriesFacts show={show({ tagline: "Winter is coming." })} />);
    expect(screen.getByText("Winter is coming.")).toBeInTheDocument();
  });

  it("omits the first-aired date when there is none", () => {
    render(<SeriesFacts show={show({ releaseDate: "" })} />);
    expect(screen.queryByText(/^First aired/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/utils.test.ts src/features/movies/MovieFacts.test.tsx src/features/series/SeriesFacts.test.tsx`
Expected: FAIL — `formatRuntime` is not exported, and neither component module resolves.

- [ ] **Step 4: Implement `formatRuntime`** (append to `src/lib/utils.ts`)

```ts
/** 139 -> "2h 19m"; 45 -> "45m"; 120 -> "2h"; null/undefined/<=0 -> null. */
export function formatRuntime(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}
```

- [ ] **Step 5: Implement `MovieFacts.tsx`**

```tsx
import React from "react";
import { formatDate, formatRuntime } from "@/lib/utils";
import type { MovieDetails } from "@/lib/types";

function MovieFacts({ movie }: { movie: MovieDetails }) {
  const release = formatDate(movie.releaseDate);
  const runtime = formatRuntime(movie.runtime);

  if (!release && !runtime && !movie.tagline && !movie.collection) return null;

  return (
    <section className="flex flex-col gap-2">
      {(release || runtime) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
          {release && <span>{release}</span>}
          {runtime && <span>{runtime}</span>}
        </div>
      )}
      {movie.tagline && <p className="italic text-white/50">{movie.tagline}</p>}
      {movie.collection && (
        <a
          href="#collection"
          className="w-fit text-sm text-white/60 underline-offset-4 transition-colors hover:text-white/90 hover:underline"
        >
          Part of {movie.collection.name}
        </a>
      )}
    </section>
  );
}

export default MovieFacts;
```

- [ ] **Step 6: Implement `SeriesFacts.tsx`**

```tsx
import React from "react";
import { formatDate } from "@/lib/utils";
import type { TvShowDetails } from "@/lib/types";

function SeriesFacts({ show }: { show: TvShowDetails }) {
  const firstAired = formatDate(show.releaseDate);
  const seasonsLabel = show.numberOfSeasons === 1 ? "1 season" : `${show.numberOfSeasons} seasons`;
  const episodesLabel = show.numberOfEpisodes === 1 ? "1 episode" : `${show.numberOfEpisodes} episodes`;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
        <span>{seasonsLabel} &middot; {episodesLabel}</span>
        {firstAired && <span>First aired {firstAired}</span>}
      </div>
      {show.tagline && <p className="italic text-white/50">{show.tagline}</p>}
    </section>
  );
}

export default SeriesFacts;
```

- [ ] **Step 7: Run tests, lint, tsc; commit**

```bash
git add src/lib/utils.ts src/lib/utils.test.ts src/features/movies/MovieFacts.tsx src/features/movies/MovieFacts.test.tsx src/features/series/SeriesFacts.tsx src/features/series/SeriesFacts.test.tsx
git commit -m "feat(movies,series): facts blocks with runtime, air-date counts and taglines"
```

---

### Task 6: `CollectionGrid` and wiring everything into both detail views

**Files:**
- Create: `src/features/movies/CollectionGrid.tsx`, `CollectionGrid.test.tsx`
- Modify: `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`

**Interfaces:**
- Consumes: `Collection` (`@/lib/types`), `MediaCard` (`@/features/media/MediaCard`), `Heading`; `MovieFacts`, `SeriesFacts`, `WatchProviders`, `Reviews` (Tasks 4–5); `getMovieProviders`/`getTvShowProviders`, `getMovieReviews`/`getTvShowReviews`, `getCollection` (Tasks 1–3).
- Produces: `<CollectionGrid collection={Collection} />` (`id="collection"`; renders nothing when `parts` is empty).

Insertion points (this is the one task that touches the two shared detail-view files — see "Merge notes" for the exact diff context):
- `MovieFacts`/`SeriesFacts` render as the **first child of `Container`** in both views, reading data already fetched for the page (no `Suspense`). Sub-project 6 (genre browse) will insert `GenreChips` before this block at merge time — noted so neither plan is surprised.
- `WatchProviders` then `Reviews`, each in their own `Suspense`, go **immediately after the Trailers `Suspense` block and before the Similar `MediaGrid` `Suspense` block**, in both views.
- `CollectionGrid`, in its own `Suspense`, goes **after the Similar block**, in `MovieDetailsView.tsx` only, gated on `movie.collection` being non-null.

- [ ] **Step 1: Write the failing `CollectionGrid` test**

`src/features/movies/CollectionGrid.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import CollectionGrid from "@/features/movies/CollectionGrid";
import type { Collection } from "@/lib/types";

vi.mock("@/features/media/MediaCard", () => ({
  default: ({ media }: { media: { title: string } }) => <div data-testid="card">{media.title}</div>,
}));

const part = (id: number, title: string): Collection["parts"][number] => ({
  mediaType: "movie", id, title, overview: "", posterPath: null, backdropPath: null,
  releaseDate: "2020-01-01", rating: 7, genres: [],
});

const collection: Collection = {
  id: 531241, name: "Spider-Man (MCU) Collection", overview: "", posterPath: null, backdropPath: null,
  parts: [part(1, "Homecoming"), part(2, "Far From Home"), part(3, "No Way Home")],
};

describe("CollectionGrid", () => {
  it("renders nothing when there are no parts", () => {
    const { container } = render(<CollectionGrid collection={{ ...collection, parts: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a #collection section headed by the collection name with one card per part", () => {
    render(<CollectionGrid collection={collection} />);
    expect(screen.getByRole("heading", { name: "Spider-Man (MCU) Collection" })).toBeInTheDocument();
    expect(document.getElementById("collection")).not.toBeNull();
    expect(screen.getAllByTestId("card")).toHaveLength(3);
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/movies/CollectionGrid.test.tsx`
Expected: FAIL, cannot resolve `@/features/movies/CollectionGrid`.

- [ ] **Step 3: Implement `CollectionGrid.tsx`**

```tsx
import React from "react";
import Heading from "@/components/Heading";
import MediaCard from "@/features/media/MediaCard";
import type { Collection } from "@/lib/types";

function CollectionGrid({ collection }: { collection: Collection }) {
  if (collection.parts.length === 0) return null;

  return (
    <section id="collection" className="flex flex-col gap-4">
      <Heading as="h2">{collection.name}</Heading>
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {collection.parts.map((part) => (
          <MediaCard media={part} key={part.id} />
        ))}
      </div>
    </section>
  );
}

export default CollectionGrid;
```

- [ ] **Step 4: Wire everything into `MovieDetailsView.tsx`**

The file currently reads in full:
```tsx
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Billboard from "@/components/Billboard";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import VideoGrid from "@/features/common/VideoGrid";
import CastRow from "@/features/people/CastRow";
import CastRowSkeleton from "@/features/people/CastRowSkeleton";
import { getMovieDetails, getMovieVideos, getSimilarMovies } from "@/lib/tmdb/movies";
import { getMovieCast } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";

async function MovieVideos({ id }: { id: string }) {
  return <VideoGrid videos={await getMovieVideos(id)} />;
}

async function MovieCast({ id }: { id: string }) {
  const cast = await getMovieCast(id).catch((e: unknown) => {
    console.warn(`cast unavailable for movie ${id}`, e);
    return [];
  });
  return <CastRow cast={cast} />;
}

async function MovieDetailsView({ id }: { id: string }) {
  const movie = await getMovieDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  return (
    <div className="flex flex-col gap-8 ">
      <Billboard media={movie} className="h-[80dvh] " />

      <Container className="flex flex-col gap-4 lg:gap-12">
        <Suspense fallback={<CastRowSkeleton />}>
          <MovieCast id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <MovieVideos id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarMovies(id)} title="Similar Movies" />
        </Suspense>
      </Container>
    </div>
  );
}

export default MovieDetailsView;
```

Add four imports after the existing `import { TmdbError } from "@/lib/tmdb/client";` line:
```tsx
import MovieFacts from "@/features/movies/MovieFacts";
import CollectionGrid from "@/features/movies/CollectionGrid";
import WatchProviders from "@/features/common/WatchProviders";
import Reviews from "@/features/common/Reviews";
import { getMovieProviders } from "@/lib/tmdb/providers";
import { getMovieReviews } from "@/lib/tmdb/reviews";
import { getCollection } from "@/lib/tmdb/collections";
```

Add three new async section components after the existing `MovieCast` function and before `MovieDetailsView`:
```tsx
async function MovieProviders({ id }: { id: string }) {
  const providers = await getMovieProviders(id).catch((e: unknown) => {
    console.warn(`watch providers unavailable for movie ${id}`, e);
    return { link: null, flatrate: [], rent: [], buy: [] };
  });
  return <WatchProviders providers={providers} />;
}

async function MovieReviews({ id }: { id: string }) {
  const reviews = await getMovieReviews(id).catch((e: unknown) => {
    console.warn(`reviews unavailable for movie ${id}`, e);
    return [];
  });
  return <Reviews reviews={reviews} />;
}

async function MovieCollection({ collectionId }: { collectionId: number }) {
  const collection = await getCollection(collectionId).catch((e: unknown) => {
    console.warn(`collection unavailable for ${collectionId}`, e);
    return null;
  });
  if (!collection) return null;
  return <CollectionGrid collection={collection} />;
}
```

Change the returned JSX from:
```tsx
      <Container className="flex flex-col gap-4 lg:gap-12">
        <Suspense fallback={<CastRowSkeleton />}>
          <MovieCast id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <MovieVideos id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarMovies(id)} title="Similar Movies" />
        </Suspense>
      </Container>
```
to:
```tsx
      <Container className="flex flex-col gap-4 lg:gap-12">
        <MovieFacts movie={movie} />

        <Suspense fallback={<CastRowSkeleton />}>
          <MovieCast id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <MovieVideos id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <MovieProviders id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <MovieReviews id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarMovies(id)} title="Similar Movies" />
        </Suspense>

        {movie.collection && (
          <Suspense fallback={null}>
            <MovieCollection collectionId={movie.collection.id} />
          </Suspense>
        )}
      </Container>
```
No other line in the file changes. `fallback={null}` is used for the three new optional sections deliberately: none of them was given a dedicated skeleton component in this plan's scope (unlike Cast/Trailers, which reused pre-existing skeletons), and all three render nothing on empty data anyway, so a skeleton would only flash briefly before collapsing back to nothing on the common case (no providers, no reviews, no collection).

- [ ] **Step 5: Wire everything into `SeriesDetailsView.tsx`**

The file currently reads in full:
```tsx
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Billboard from "@/components/Billboard";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import VideoGrid from "@/features/common/VideoGrid";
import CastRow from "@/features/people/CastRow";
import CastRowSkeleton from "@/features/people/CastRowSkeleton";
import SeasonPicker from "@/features/series/SeasonPicker";
import { getSimilarTvShows, getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";
import { getTvShowCast } from "@/lib/tmdb/credits";
import { TmdbError } from "@/lib/tmdb/client";

async function SeriesVideos({ id }: { id: string }) {
  return <VideoGrid videos={await getTvShowVideos(id)} />;
}

async function SeriesCast({ id }: { id: string }) {
  const cast = await getTvShowCast(id).catch((e: unknown) => {
    console.warn(`cast unavailable for tv ${id}`, e);
    return [];
  });
  return <CastRow cast={cast} />;
}

async function SeriesDetailsView({ id }: { id: string }) {
  const show = await getTvShowDetails(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  return (
    <div className="flex flex-col gap-8 ">
      <Billboard media={show} className="h-[80dvh] " />

      <Container className="flex flex-col gap-4 lg:gap-12 ">
        <SeasonPicker seriesId={id} seasons={show.seasons} />

        <Suspense fallback={<CastRowSkeleton />}>
          <SeriesCast id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <SeriesVideos id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarTvShows(id)} title="Similar Tv Shows" />
        </Suspense>
      </Container>
    </div>
  );
}

export default SeriesDetailsView;
```

Add three imports after the existing `import { TmdbError } from "@/lib/tmdb/client";` line:
```tsx
import SeriesFacts from "@/features/series/SeriesFacts";
import WatchProviders from "@/features/common/WatchProviders";
import Reviews from "@/features/common/Reviews";
import { getTvShowProviders } from "@/lib/tmdb/providers";
import { getTvShowReviews } from "@/lib/tmdb/reviews";
```

Add two new async section components after the existing `SeriesCast` function and before `SeriesDetailsView`:
```tsx
async function SeriesProviders({ id }: { id: string }) {
  const providers = await getTvShowProviders(id).catch((e: unknown) => {
    console.warn(`watch providers unavailable for tv ${id}`, e);
    return { link: null, flatrate: [], rent: [], buy: [] };
  });
  return <WatchProviders providers={providers} />;
}

async function SeriesReviews({ id }: { id: string }) {
  const reviews = await getTvShowReviews(id).catch((e: unknown) => {
    console.warn(`reviews unavailable for tv ${id}`, e);
    return [];
  });
  return <Reviews reviews={reviews} />;
}
```

Change the returned JSX from:
```tsx
      <Container className="flex flex-col gap-4 lg:gap-12 ">
        <SeasonPicker seriesId={id} seasons={show.seasons} />

        <Suspense fallback={<CastRowSkeleton />}>
          <SeriesCast id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <SeriesVideos id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarTvShows(id)} title="Similar Tv Shows" />
        </Suspense>
      </Container>
```
to:
```tsx
      <Container className="flex flex-col gap-4 lg:gap-12 ">
        <SeriesFacts show={show} />

        <SeasonPicker seriesId={id} seasons={show.seasons} />

        <Suspense fallback={<CastRowSkeleton />}>
          <SeriesCast id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <SeriesVideos id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <SeriesProviders id={id} />
        </Suspense>

        <Suspense fallback={null}>
          <SeriesReviews id={id} />
        </Suspense>

        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarTvShows(id)} title="Similar Tv Shows" />
        </Suspense>
      </Container>
```
No other line in the file changes. Series has no `CollectionGrid` (TMDB has no TV collection concept).

- [ ] **Step 6: Run tests, lint, tsc, build; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit && npm run build`
Expected: all pass; the route table is unchanged (no new routes — this task only adds sections to the two existing detail pages).

```bash
git add src/features/movies/CollectionGrid.tsx src/features/movies/CollectionGrid.test.tsx src/features/movies/MovieDetailsView.tsx src/features/series/SeriesDetailsView.tsx
git commit -m "feat(movies,series): wire facts, watch providers, reviews and collection into both detail pages"
```

---

### Task 7: Visual harness: `movies-634649` page, two behavior checks, re-baseline

**Files:**
- Modify: `scripts/visual/shoot.mjs`, `scripts/visual/behavior.mjs`, `scripts/visual/README.md`, `scripts/visual/baseline/*`

- [ ] **Step 1: Add the new page to `shoot.mjs`**

`shoot.mjs`'s `main()` currently ends its literal pushes with:
```js
    pagesToShoot.push({ slug: 'people-287', path: '/people/287' });
    pagesToShoot.push({ slug: 'series-1399-season-1', path: '/series/1399/season/1' });
    pagesToShoot.push({
      slug: 'series-1399-season-1-episode-1',
      path: '/series/1399/season/1/episode/1',
    });
```
Add immediately after that block:
```js
    pagesToShoot.push({ slug: 'movies-634649', path: '/movies/634649' });
```
Page count goes 11 → 12, PNG count 33 → 36.

- [ ] **Step 2: Add two behavior checks to `behavior.mjs`**

The file's last check is currently numbered 12 (`'12. episode page shows guest stars and walks next/previous'`), immediately followed by `await browser.close();`. Insert two new checks, 13 and 14, between them:

```js
await test('13. watch providers render when available, and a review can be expanded', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  const providersSection = page.locator('section').filter({ hasText: 'Where to watch' });
  const hasProviders = await providersSection.count();
  if (hasProviders > 0) {
    const logos = await providersSection.locator('img').count();
    if (logos < 1) throw new Error('Where to watch section has no provider logos');
  }
  const toggle = page.getByRole('button', { name: 'Read more' }).first();
  const hasReviews = await toggle.count();
  let reviewResult = 'no reviews to expand';
  if (hasReviews > 0) {
    await toggle.click();
    const collapsed = await page.getByRole('button', { name: 'Show less' }).count();
    if (collapsed < 1) throw new Error('Read more did not turn into Show less');
    reviewResult = 'expanded a review';
  }
  return `providers section present=${hasProviders > 0}; ${reviewResult}`;
});

await test('14. Part of collection link scrolls to a collection grid with at least 2 cards', D, async (page) => {
  await page.goto(base + '/movies/634649', { waitUntil: 'networkidle' });
  const link = page.getByRole('link', { name: /^Part of / });
  if (!(await link.count())) throw new Error('no "Part of" collection link on /movies/634649');
  await link.first().click();
  await page.waitForTimeout(600);
  const target = page.locator('#collection');
  if (!(await target.count())) throw new Error('no #collection section on the page');
  const cards = await target.locator('h4.truncate').count();
  if (cards < 2) throw new Error(`collection grid has fewer than 2 cards (${cards})`);
  const inView = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top >= -10 && r.top <= window.innerHeight;
  });
  if (!inView) throw new Error('#collection was not scrolled into view after clicking the link');
  return `scrolled to #collection with ${cards} cards`;
});
```
(`h4.truncate` is `MediaCard`'s title element, the same selector checks 10 and 12 already rely on.) The harness's `test()` wrapper already fails a check on any unfiltered console error, so "zero console errors" from the task scope is enforced by the harness itself, not by an assertion inside these checks.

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
Expected: `movies-969681-*` FAILs at all three viewports (new Facts block, Reviews section — 12 real reviews — and a Collection grid all push content down and add height); `series-51025-*` FAILs (new Facts block only — no US providers, no reviews for this title); `movies-634649-*` reported as missing from the baseline (new page). Every other slug PASSes. Behavior: 14/14, plus spa-nav 5/5. If `home`/`*-popular` fail, inspect the diff PNG per the README's live-data-drift rule before deciding.

- [ ] **Step 4: Inspect and re-baseline**

Open `scripts/visual/out/report/movies-969681-1440.diff.png` and `series-51025-1440.diff.png` with the Read tool: for `movies-969681`, the new regions must be exactly a Facts block (release date, runtime, tagline, "Part of Spider-Man (MCU) Collection" link) right under the billboard, a Reviews section between Trailers and Similar, and a `#collection` grid after Similar — everything else shifted down, unchanged. For `series-51025`, the only new region must be a Facts block (season/episode counts, first aired) right under the billboard. Also open `movies-634649-1440.png` from the candidate directory and confirm it renders the Facts block with a working-looking "Part of" link, a Watch Providers section with at least one provider logo, and (since `634649` is also in the Spider-Man collection) a Collection grid. Then:
```bash
cp scripts/visual/out/candidate/movies-969681-*.png \
   scripts/visual/out/candidate/series-51025-*.png \
   scripts/visual/out/candidate/movies-634649-*.png \
   scripts/visual/baseline/
node -e '
const fs=require("fs");
const b=JSON.parse(fs.readFileSync("scripts/visual/baseline/manifest.json"));
const c=JSON.parse(fs.readFileSync("scripts/visual/out/candidate/manifest.json"));
const take=new Set(["movies-969681","series-51025","movies-634649"]);
b.pages=b.pages.filter(p=>!take.has(p.slug)).concat(c.pages.filter(p=>take.has(p.slug)));
fs.writeFileSync("scripts/visual/baseline/manifest.json",JSON.stringify(b,null,2));'
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
```
Expected: 36/36 PASS, Manifest differences: None.

- [ ] **Step 5: README and commit**

In `scripts/visual/README.md`: change the page count from 11 to 12 and the behavior count from 12 to 14; add `/movies/634649` to the page list with a one-line note that it is shot fixed (like the other detail pages) specifically to exercise Watch Providers and the collection "Part of" link, since the `MOVIE_DETAIL_ID` baseline (`969681`) has no US watch-providers data; update the "This runs `behavior.mjs`" sentence to mention checks 13 and 14; add a dated re-baseline entry:
```
2026-09-12 — Detail enrichment: movies-969681 re-baselined for the new Facts block, Reviews section (12 real reviews) and Collection grid (Spider-Man (MCU) Collection); series-51025 re-baselined for the new Facts block only (no US watch providers or reviews for that title). movies-634649 added as a new baseline to cover Watch Providers and the "Part of" collection link.
```
```bash
git add scripts/visual/shoot.mjs scripts/visual/behavior.mjs scripts/visual/README.md scripts/visual/baseline
git commit -m "test(visual): cover watch providers, reviews and collections; re-baseline detail pages"
```

---

### Task 8: Docs

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Edit**

- `src/lib/tmdb/` line: add `providers.ts`, `reviews.ts`, `collections.ts` to the parenthesised file list, so it reads: `` `client.ts`, `images.ts`, `genres.ts`, `videos.ts`, `credits.ts`, `movies.ts`, `series.ts`, `seasons.ts`, `people.ts`, `providers.ts`, `reviews.ts`, `collections.ts`; raw types stay inside. ``
- Data flow: add one sentence after the existing optional-sections sentence: "Movie and series detail pages also render watch providers (`PROVIDER_REGION = \"US\"` only), the first page of reviews (capped at 5 in the UI), and, for movies with a `belongs_to_collection`, a `#collection` grid — all three follow the same optional-section catch/`console.warn`/empty-render pattern, each behind its own `Suspense`."
- Layout / Commands: no change (no new routes, no new scripts).

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: watch providers, reviews and collections"
```

---

## Merge notes

Shared files this plan touches, and the exact insertion points, for whoever merges sub-projects 4, 5 and 6 in order:

- **`src/lib/tmdb/types.raw.ts`** — purely additive. One new interface field (`belongs_to_collection?` on the pre-existing `RawMovieDetails`, added in Task 3) and one new block appended at the end of the file, headed `// --- detail-enrichment ---` (added across Tasks 1–3: `RawWatchProvider`/`RawWatchProviderRegion`/`RawWatchProviderResponse`, then `RawReviewAuthorDetails`/`RawReview`/`RawReviewList`, then `RawCollection`). No existing line is edited except the one `RawMovieDetails` field addition.
- **`src/lib/types/index.ts`** — one additive line, `export * from "./enrichment";`, appended after the existing `export * from "./person";` line.
- **`src/lib/types/movie.ts`** — one additive field, `collection: { id: number; name: string } | null;`, appended inside the existing `MovieDetails` interface (Task 3). No other line changes.
- **`src/lib/tmdb/movies.ts`** — one additive field in the object returned by `mapMovieDetails` (Task 3), inserted after the existing `tagline: raw.tagline,` line. No other line changes. Not listed as a shared/contested file in the planning brief (no other parallel sub-project touches `movies.ts`), so collision risk is low.
- **`src/lib/utils.ts`** — one additive function, `formatRuntime` (Task 5), appended at the end of the file.
- **`src/features/movies/MovieDetailsView.tsx`** — per the brief's target order `[6: GenreChips] → [4: MovieFacts] → Cast → Trailers → [4: WatchProviders] → [4: Reviews] → Similar → [4: Collection grid]`: `<MovieFacts movie={movie} />` is inserted as the literal first child of `Container`, immediately before the pre-existing `<Suspense fallback={<CastRowSkeleton />}>` line; `<Suspense><MovieProviders .../></Suspense>` and `<Suspense><MovieReviews .../></Suspense>` are inserted immediately after the pre-existing `<Suspense fallback={<ListSkeleton itemsNumber={4} />}><MovieVideos id={id} /></Suspense>` block and before the pre-existing Similar `<Suspense><MediaGrid .../></Suspense>` block; the collection `<Suspense>` is appended immediately after that Similar block, still inside `Container`. Sub-project 6 will insert `GenreChips` before `MovieFacts` at merge time — this plan does not create `GenreChips` and does not reserve space for it beyond stating the order.
- **`src/features/series/SeriesDetailsView.tsx`** — same shape: `<SeriesFacts show={show} />` is inserted as the literal first child of `Container`, immediately before the pre-existing `<SeasonPicker seriesId={id} seasons={show.seasons} />` line; the Providers/Reviews `Suspense` pair is inserted after the pre-existing Trailers `Suspense` block (`<SeriesVideos id={id} />`) and before the pre-existing Similar `Suspense` block. No `CollectionGrid` for series.
- **`scripts/visual/shoot.mjs`** — one additive `pagesToShoot.push({ slug: 'movies-634649', path: '/movies/634649' })` line, appended after the existing `series-1399-season-1-episode-1` push.
- **`scripts/visual/behavior.mjs`** — two additive `await test(...)` calls, numbered 13 and 14, appended after the existing check 12 and before `await browser.close();`.
- **`scripts/visual/README.md`**, **`scripts/visual/baseline/*`** — additive: page/behavior counts bumped, a new page documented, three re-baseline entries dated 2026-09-12 (`movies-969681`, `series-51025` re-baselined; `movies-634649` added). `series-1399-*` and `people-287` baselines from earlier sub-projects are untouched.
- **`CLAUDE.md`** — one additive task at the end (Task 8), touching only the `src/lib/tmdb/` file list and one new Data flow sentence.

No file in this list is edited by more than one line-range per sub-project; every insertion above quotes the exact neighbouring line(s) it sits next to, so a three-way merge of 4 → 5 → 6 should apply without manual conflict resolution beyond the stated, expected overlaps (`Container`'s first child in both detail views, and the barrel/`types.raw.ts`/harness append points).

---

## Self-review

- **Spec coverage.** Section 2 row 4 (Detail enrichment: watch providers, reviews, movie/series facts, collections) ✔ all tasks. Section 4 `/movies/[id]`: WatchProviders ✔ T1/T4/T6, Reviews ✔ T2/T4/T6, required-vs-optional split (details required; providers/reviews/similar/collection optional, `.catch` → `console.warn` → empty) ✔ T6. Section 4 `/series/[id]`: same, minus Collection (TV has no TMDB collection concept) ✔ T6. Section 3.2's TMDB module sketch (`movies.ts: providers(id), reviews(id), collection(id)`; `series.ts: providers(id), reviews(id)`) is implemented as three separate focused modules (`providers.ts`, `reviews.ts`, `collections.ts`) instead — the same deliberate deviation the People (`credits.ts`) and Seasons/Episodes (`seasons.ts`) plans already made and justified: one coherent unit of data, its own fixtures, its own test file, rather than growing `movies.ts`/`series.ts` further. Section 3.2's type sketch (`WatchProvider`/`Review` in `common.ts`, `Collection` in `movie.ts`) is likewise placed in a new `lib/types/enrichment.ts` per the shared planning brief's explicit file-ownership rule for this sub-project ("prefer a NEW file per sub-project ... `lib/types/enrichment.ts`"), which supersedes the spec's original sketch for this multi-plan merge. Section 7 tests: every mapper tested against a recorded fixture (`providers.test.ts`, `reviews.test.ts`, `collections.test.ts`, extended `movies.test.ts`), every component tested (`RatingBadge`, `WatchProviders`, `Reviews`, `MovieFacts`, `SeriesFacts`, `CollectionGrid`), harness extended and re-baselined ✔ T7.
- **Placeholders:** none. Every step carries the exact code or the exact command it needs; no `TBD`, `TODO`, or "similar to" deferrals. The one explicit conditional instruction (Task 3, Step 1: "if `belongs_to_collection` is null... pick another movie") is a verification branch with concrete follow-up actions, not an unresolved placeholder — and it was exercised live on 2026-09-12, confirming `634649` does have `belongs_to_collection: { id: 531241, name: "Spider-Man (MCU) Collection" }`, so no substitution is needed as of this writing.
- **Type consistency.** `WatchProvider`/`WatchProviders` (T1) and `Review` (T2) and `Collection` (T3) all live in `lib/types/enrichment.ts`, exported through the barrel, and are consumed by `providers.ts`/`reviews.ts`/`collections.ts` (mappers), `WatchProviders.tsx`/`Reviews.tsx`/`CollectionGrid.tsx` (UI), and the two detail views (T6). `MovieDetails.collection: { id, name } | null` (T3) is consumed by `MovieFacts.tsx` (T5) and `MovieDetailsView.tsx` (T6) — deliberately a narrower inline shape than the full `Collection` type, since the movie itself only ever needs the id (to fetch the full collection) and the name (to render the "Part of" link) before that fetch resolves. `formatRuntime` (T5, `lib/utils.ts`) is consumed only by `MovieFacts.tsx`. `PROVIDER_REGION` is exported once (`providers.ts`) and asserted only in its own test. `mapReview`'s `createdAt` contract (first 10 characters of TMDB's `created_at`) is documented at the mapper and consumed correctly by `formatDate` in `Reviews.tsx` without any special-casing there.
- **Landmines carried from recon, restated so no task trips on them.** `Heading` silently drops `h1` children — every new section here uses `<Heading as="h2">`, never `h1` (T4, T5, T6). `formatDate` returns `null` for anything that is not a plain `"YYYY-MM-DD"` string, including a full ISO timestamp — `reviews.ts` truncates `created_at` at the mapper boundary rather than teaching `formatDate` a new format (T2). TMDB's watch-providers endpoint can return `results: {}` with no keys at all, not just a `results.US` that is absent — both are handled identically by `mapWatchProviders`'s single `if (!region) return EMPTY_PROVIDERS` guard, and both real fixtures (`movie/969681`, `tv/51025`) happen to exercise one branch each (T1). `movie/969681` and `movie/634649` are both members of TMDB collection `531241`, confirmed live — so `movies-969681`'s re-baseline in T7 gains a real Collection grid too, not just Facts and Reviews; the plan states this explicitly rather than silently under-describing the diff. `npm test` defaults to watch mode — always `-- --run`. Neither `MovieDetailsView.tsx` nor `SeriesDetailsView.tsx` has any line reordered or edited beyond the stated insertions, so no other sub-project's baseline (`people-287`, `series-1399-season-1*`) is affected by this plan.
