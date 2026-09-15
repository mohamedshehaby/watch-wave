# Detail Depth (Keywords, External Links, Galleries, Networks, Certification) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deepen every detail page — movies, series, episodes and people gain keywords (with browsable `/keywords/[id]` pages), external links, image galleries with a keyboard-driven lightbox, series networks (with browsable `/networks/[id]` pages) and a US certification badge.

**Architecture:** Five new focused TMDB modules — `lib/tmdb/keywords.ts`, `externalIds.ts`, `gallery.ts` (server-side image fetching, kept out of the client-safe `images.ts`), `networks.ts`, `certifications.ts` — each with a pure mapper and a getter per media type, following the precedent `providers.ts`/`reviews.ts`/`collections.ts` set. One new client-safe domain-type file, `lib/types/detail.ts`, carries `Keyword`, `ExternalLinks`, `ImageInfo`, `MediaImages` and `Certification`. UI lives in `features/common/` (`KeywordChips`, `ExternalLinks`, `CertificationBadge`, `ImageGallery` + `Lightbox`), `features/series/` (`NetworkRow`, `NetworkView`) and `features/media/` (`KeywordView`). `MovieFacts`/`SeriesFacts`/`PersonHero` stay synchronous and unit-testable: they gain optional `ReactNode` **slot props** that the detail views fill with `Suspense`-wrapped async section components, so the certification and external-links fetches stream independently instead of blocking the page. Two new grid routes, `app/keywords/[id]` and `app/networks/[id]`, follow `GenreGridView`'s required-header-then-suspended-grid shape.

**Tech Stack:** Next 16 App Router, React 19, TypeScript 5.9, Tailwind 4, Vitest + RTL, Playwright harness in `scripts/visual/`. HeroUI v3 `Modal` (lightbox overlay) and `Chip` (certification badge) are the only HeroUI components introduced — both APIs were read from `mcp__heroui-react__get_component_docs` while writing this plan, and any further HeroUI markup must be re-checked the same way. `react-icons/fa6` (`FaImdb`, `FaFacebookF`, `FaInstagram`, `FaXTwitter`, `FaGlobe`) supplies the external-link icons; it is already a dependency. No new npm dependencies.

**Spec:** `docs/superpowers/specs/2026-09-12-discovery-and-polish-design.md` — this is sub-project **C: Detail depth**. In scope: §3.2 rows `lib/tmdb/keywords.ts`, `externalIds.ts`, `gallery.ts`, `networks.ts`, `certifications.ts` and the `detail.ts` type block; §3.3 rows `/keywords/[id]` and `/networks/[id]`; §3.4 slots **2** (`CertificationBadge`, `ExternalLinks`, `NetworkRow` inside `MovieFacts`/`SeriesFacts`), **7** (`ImageGallery`) and **11** (`KeywordChips`), plus the episode stills gallery and the person hero's `ExternalLinks`; §3.5 "C: Detail depth"; §4 (new optional sections: keywords, external links, images, networks, certification; new required data: keyword header, network header); §5 (fixtures, RTL, new harness slugs `keywords-9715` / `networks-213`).

**Shared brief:** `scratchpad/planning/discovery-brief.md`. Four sub-projects (A Discovery, B Search palette + people, C this plan, D Quality + polish) are planned and executed in parallel in separate git worktrees off `program/discovery-polish` and merge in order **D → A → B → C**. C merges last.

## Global Constraints

- Branch off `program/discovery-polish` (`2214730` or later): `git checkout -b feat/detail-depth program/discovery-polish`, in a worktree under `.worktrees/`. Never commit to `main` or to `program/discovery-polish`. Never run `git reset`, `git rebase`, `git commit --amend`, or any other history rewrite on this branch.
- Env var names stay exactly `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY`. The `TMBD` misspelling is deliberate; do not "fix" it. Never expose `TMDB_API_KEY` to the client; never commit a fixture containing it (every fixture-recording step below ends with a leak check).
- `MediaType` is `"movie" | "tv"`. Every internal href comes from `src/app/paths.ts`; this plan adds exactly two builders, `paths.keyword` and `paths.network` (Task 1), each with a `paths.test.ts` case.
- Nothing outside `src/lib/tmdb` imports `src/lib/tmdb/types.raw.ts`. Domain types are imported from the barrel `@/lib/types`. Client components import only `@/lib/types` and `@/lib/tmdb/images` from `lib/` — never a `lib/tmdb/*` fetch module.
- `src/lib/tmdb/images.ts` stays **client-safe and untouched**: all server-side image fetching goes in the new `lib/tmdb/gallery.ts`. `images.ts`'s `backdropUrl`/`stillUrl`/`logoUrl` are reused as-is for building `src` values.
- **`src/components/Heading.tsx` only implements `as="h2"`.** `as="h1"` and `h3`–`h6` render an *empty element and silently drop their children*. Every new section heading uses `<Heading as="h2">`; the `/keywords/[id]` and `/networks/[id]` page titles use a raw `<h1>`, exactly as `PersonHero.tsx`, `SeasonView.tsx` and `GenreGridView.tsx` do.
- Required vs optional data (spec §4). **Optional** (each `.catch()`es its own error, `console.warn`s, renders nothing, and sits behind its own `<Suspense>`): movie/tv keywords, external links (movie, tv, person), images (movie, tv, episode stills), certification / content rating. **Required** (TMDB 404 → `notFound()`, any other error propagates to the route's `error.tsx`): the keyword header on `/keywords/[id]` and the network header on `/networks/[id]`. Networks themselves are read off the already-fetched `TvShowDetails` and never fetched separately on a detail page.
- `CERTIFICATION_REGION = "US"` is the only region read from `/movie/{id}/release_dates` and `/tv/{id}/content_ratings`; it is a documented constant in `lib/tmdb/certifications.ts`, not an env var or user setting. Movie certification prefers release type `3` (theatrical) and falls back to the first US entry that carries a non-empty certification string.
- `GALLERY_LIMIT = 12` per list, sorted by `vote_count` descending in the mapper (spec §3.2). TMDB returns up to several hundred posters for a popular title; the cap keeps the page one scrollable row and the payload small.
- **HeroUI v3 rule:** before writing or changing any HeroUI markup in this plan's code, run `mcp__heroui-react__get_component_docs(["<Name>"])` and follow what it returns. Never write v3 API from memory. `Modal` is compound (`Modal.Backdrop` / `Modal.Container` / `Modal.Dialog` / `Modal.Header` / `Modal.Body` / `Modal.Footer` / `Modal.CloseTrigger`) and is used here in its **controlled** form (`Modal.Backdrop isOpen onOpenChange`, no `<Modal>` wrapper), exactly as the docs' "Controlled State" example and the existing `VideoItem.tsx` do. `Chip` is compound too (plain-text children are auto-wrapped in `Chip.Label`) and takes only `children`/`className`/`color`/`variant`/`size` — it does **not** document a pass-through for arbitrary DOM props, so anything extra (a `title`, a wrapper `aria-label`) goes on an element around it.
- Existing pages stay pixel-identical except this sub-project's own intentional sections. Re-baseline only the slugs named in Task 9, after reading the diff PNGs.
- Commit after every task with the message given; trailer on every commit:
  ```
  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Tasks 7, 8 and 9 also `npm run build`. `npm test` alone starts Vitest in **watch** mode — always pass `-- --run`. There is no `typecheck` script; use `npx tsc --noEmit`.
- Stage explicit paths only; verify with `git show --stat HEAD`.
- Project path contains a space: always quote `"/Users/moshehaby/Projects/Next JS/watch-wave"`.
- Fixed ids for fixtures and the harness: movie `969681`, movie `634649`, series `51025`, person `287`, series `1399` s1e1, keyword `9715` (superhero), network `213` (Netflix).
- **Parallel-execution rules.** All new logic goes in **new** files. Shared files get small, delimited, additive edits, each its own step:
  - `src/lib/tmdb/types.raw.ts`: one appended block headed `// --- C: detail depth ---` (Task 1).
  - `src/lib/types/`: one new file, `detail.ts`, plus one `export *` line in `index.ts` (Task 1).
  - `src/app/paths.ts`: two entries appended at the **end** of the `paths` object (Task 1). A changes `movieGenre`/`seriesGenre` and adds `trending`; B adds `people`; those are different lines.
  - `MovieFacts.tsx` / `SeriesFacts.tsx` / `PersonHero.tsx` / `EpisodeView.tsx` / `PersonView.tsx` / `MovieDetailsView.tsx` / `SeriesDetailsView.tsx`: only C edits these in this program, and only by inserting (plus the two slot props and the one widened empty-guard condition in the Facts components, which are C-owned by the brief).
  - `src/lib/tmdb/discover.ts` + `discover.test.ts`: a **temporary** C block (Task 8) that A's real implementation replaces at merge time. See Task 8 and Merge notes.
  - `scripts/visual/shoot.mjs`, `behavior.mjs`, `README.md`, `baseline/*`: additive (Task 9). C's behavior checks are numbered **29–32** (A 21–24, B 25–28, D 33–37).
  - `CLAUDE.md`: one task at the end (Task 10), additive lines in the existing sections.
- **Two deliberately temporary blocks** this plan introduces, both marked in the source and both deleted by the merge agent:
  1. `// --- C: temporary until B merges ---` in `src/lib/types/detail.ts` (the `Network` interface, which B's `lib/types/crew.ts` owns) and in `src/features/series/SeriesFacts.tsx` (the structural read of `show.networks`, which B adds to `TvShowDetails`).
  2. `// --- C: temporary until A merges ---` in `src/lib/tmdb/discover.ts` and `discover.test.ts` (the `keywordId`/`networkId` params, which A owns).
- The new route pages keep the existing local `parsePage` pattern used by `app/movies/genre/[id]/page.tsx`. One-line note in each: `// D replaces this with @/lib/params.` The merge agent switches them.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `src/lib/tmdb/types.raw.ts` | + appended `// --- C: detail depth ---` raw-shape block | 1 |
| `src/lib/types/detail.ts`, `src/lib/types/index.ts` | `Keyword`, `ExternalLinks`, `ImageInfo`, `MediaImages`, `Certification`, temporary `Network`; barrel line | 1 |
| `src/app/paths.ts`, `src/app/paths.test.ts` | + `paths.keyword`, `paths.network` | 1 |
| `src/lib/tmdb/keywords.ts`, `keywords.test.ts` | `mapKeyword`, `getMovieKeywords`, `getTvKeywords`, `getKeyword` | 2 |
| `src/lib/tmdb/__fixtures__/movie-keywords-969681.json`, `tv-keywords-51025.json`, `keyword-9715.json` | recorded keyword responses | 2 |
| `src/lib/tmdb/externalIds.ts`, `externalIds.test.ts` | `mapExternalLinks`, `getMovieExternalIds`, `getTvExternalIds`, `getPersonExternalIds` | 3 |
| `src/lib/tmdb/__fixtures__/movie-external-ids-969681.json`, `tv-external-ids-51025.json`, `person-external-ids-287.json` | recorded external ids | 3 |
| `src/lib/tmdb/certifications.ts`, `certifications.test.ts` | `CERTIFICATION_REGION`, `mapMovieCertification`, `mapTvContentRating`, getters | 4 |
| `src/lib/tmdb/__fixtures__/movie-release-dates-969681.json`, `tv-content-ratings-51025.json` | recorded certification sources | 4 |
| `src/lib/tmdb/gallery.ts`, `gallery.test.ts` | `GALLERY_LIMIT`, `mapImage`, `topImages`, `mapMediaImages`, `getMovieImages`, `getTvImages`, `getEpisodeImages` | 4 |
| `src/lib/tmdb/networks.ts`, `networks.test.ts` | `mapNetwork`, `getNetwork` | 4 |
| `src/lib/tmdb/__fixtures__/movie-images-969681.json`, `tv-images-51025.json`, `tv-episode-images-1399-1-1.json`, `network-213.json` | recorded images and network | 4 |
| `src/features/common/KeywordChips.tsx`, `.test.tsx` | keyword chip links | 5 |
| `src/features/common/ExternalLinks.tsx`, `.test.tsx` | icon links, nothing when all null | 5 |
| `src/features/common/CertificationBadge.tsx`, `.test.tsx` | HeroUI `Chip` badge, nothing when null | 5 |
| `src/features/series/NetworkRow.tsx`, `.test.tsx` | network logos/names linking to `/networks/[id]` | 5 |
| `src/features/common/Lightbox.tsx`, `.test.tsx` | client thumbnails + HeroUI `Modal` overlay, arrow keys, counter | 6 |
| `src/features/common/ImageGallery.tsx`, `.test.tsx` | server section shell around `Lightbox` | 6 |
| `src/features/movies/MovieFacts.tsx`, `src/features/series/SeriesFacts.tsx`, `src/features/people/PersonHero.tsx` | + `certification`/`links` slots, `NetworkRow` | 7 |
| `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`, `src/features/people/PersonView.tsx`, `src/features/series/EpisodeView.tsx` | wire the optional sections in | 7 |
| `src/lib/tmdb/discover.ts`, `discover.test.ts` | temporary `keywordId`/`networkId` params (A owns the real thing) | 8 |
| `src/features/media/KeywordView.tsx`, `src/features/series/NetworkView.tsx` | keyword/network browse views | 8 |
| `src/app/keywords/[id]/{page,loading,error}.tsx`, `src/app/networks/[id]/{page,loading,error}.tsx` | the two new routes | 8 |
| `scripts/visual/shoot.mjs`, `behavior.mjs`, `README.md`, `baseline/*` | + 2 pages, behavior checks 29–32, re-baselines | 9 |
| `CLAUDE.md` | routes, modules, data-flow notes | 10 |

---

### Task 1: Domain types, raw types and the two new `paths` builders

**Files:**
- Create: `src/lib/types/detail.ts`
- Modify: `src/lib/tmdb/types.raw.ts` (append), `src/lib/types/index.ts` (one line), `src/app/paths.ts` (two entries at the end of the object), `src/app/paths.test.ts` (one new `it`)

**Interfaces:**
- Consumes: nothing (this is the foundation task).
- Produces:
  ```ts
  // @/lib/types  (via src/lib/types/detail.ts + the index.ts barrel)
  export interface Keyword { id: number; name: string }
  export interface ExternalLinks { imdb: string | null; facebook: string | null; instagram: string | null; twitter: string | null; homepage: string | null }
  export interface ImageInfo { path: string; width: number; height: number; aspectRatio: number }
  export interface MediaImages { backdrops: ImageInfo[]; posters: ImageInfo[] }
  export interface Certification { rating: string | null; releaseDate: string | null }
  export interface Network { id: number; name: string; logoPath: string | null } // TEMPORARY — B owns this in lib/types/crew.ts

  // @/lib/tmdb/types.raw (server-only)
  export interface RawKeyword { id: number; name: string }
  export interface RawMovieKeywords { id: number; keywords: RawKeyword[] }
  export interface RawTvKeywords { id: number; results: RawKeyword[] }
  export interface RawExternalIds { id: number; imdb_id?: string | null; facebook_id?: string | null; instagram_id?: string | null; twitter_id?: string | null }
  export interface RawImage { file_path: string; width: number; height: number; aspect_ratio: number; vote_average: number; vote_count: number }
  export interface RawImageList { id: number; backdrops: RawImage[]; posters: RawImage[] }
  export interface RawEpisodeImageList { id: number; stills: RawImage[] }
  export interface RawNetwork { id: number; name: string; logo_path: string | null; origin_country: string; headquarters: string; homepage: string }
  export interface RawReleaseDate { certification: string; release_date: string; type: number }
  export interface RawReleaseDateRegion { iso_3166_1: string; release_dates: RawReleaseDate[] }
  export interface RawReleaseDates { id: number; results: RawReleaseDateRegion[] }
  export interface RawContentRating { iso_3166_1: string; rating: string }
  export interface RawContentRatings { id: number; results: RawContentRating[] }

  // @/app/paths
  paths.keyword(id: string | number, opts?: { type?: "movie" | "tv"; page?: number }): string
  paths.network(id: string | number, page?: number): string
  ```

- [ ] **Step 1: Write the failing `paths` test**

Append one `it` block to `src/app/paths.test.ts`, immediately after the existing `it("builds search and genre routes with encoding and optional page", ...)` block and before `it("builds static routes", ...)`:

```ts
  it("builds keyword and network routes", () => {
    expect(paths.keyword(9715)).toBe("/keywords/9715");
    // "movie" is the route's default type, so it is left out of the canonical URL.
    expect(paths.keyword(9715, { type: "movie" })).toBe("/keywords/9715");
    expect(paths.keyword(9715, { type: "tv" })).toBe("/keywords/9715?type=tv");
    expect(paths.keyword(9715, { type: "tv", page: 2 })).toBe("/keywords/9715?type=tv&page=2");
    expect(paths.keyword(9715, { page: 3 })).toBe("/keywords/9715?page=3");
    expect(paths.keyword("9715")).toBe("/keywords/9715");
    expect(paths.network(213)).toBe("/networks/213");
    expect(paths.network(213, 2)).toBe("/networks/213?page=2");
  });
```

- [ ] **Step 2: Run it, expect failure**

Run: `npm test -- --run src/app/paths.test.ts`
Expected: FAIL — `paths.keyword is not a function`.

- [ ] **Step 3: Add the two builders**

In `src/app/paths.ts`, add two entries at the **end** of the `paths` object, immediately after the existing `seriesGenre` entry (do not change any existing line):

```ts
  seriesGenre: (genreId: Id, page?: number) =>
    withPage(`/series/genre/${genreId}`, page),
  // `type` is omitted when it is the route's default ("movie") so the canonical
  // keyword URL stays /keywords/<id>.
  keyword: (id: Id, opts: { type?: "movie" | "tv"; page?: number } = {}) =>
    withPage(
      opts.type === "tv" ? `/keywords/${id}?type=tv` : `/keywords/${id}`,
      opts.page,
    ),
  network: (id: Id, page?: number) => withPage(`/networks/${id}`, page),
};
```
The literal union `"movie" | "tv"` is written inline rather than importing `MediaType`, so `paths.ts` keeps its current zero-import header and C's diff touches only the end of the object.

- [ ] **Step 4: Run the test, expect pass**

Run: `npm test -- --run src/app/paths.test.ts`
Expected: PASS.

- [ ] **Step 5: Create `src/lib/types/detail.ts`**

```ts
/** One TMDB keyword, from /{movie,tv}/{id}/keywords and /keyword/{id}. */
export interface Keyword {
  id: number;
  name: string;
}

/**
 * Ready-to-render absolute URLs, or null when TMDB has no id for that service.
 * The mapper (lib/tmdb/externalIds.ts) turns TMDB's bare handles/ids into these,
 * so no UI component ever has to know a service's URL shape.
 */
export interface ExternalLinks {
  imdb: string | null;
  facebook: string | null;
  instagram: string | null;
  twitter: string | null;
  homepage: string | null;
}

/** One image from a TMDB /images response. `path` is TMDB-relative; build a src with lib/tmdb/images.ts. */
export interface ImageInfo {
  path: string;
  width: number;
  height: number;
  aspectRatio: number;
}

/** Backdrops and posters for one title, each already capped and sorted by the mapper. */
export interface MediaImages {
  backdrops: ImageInfo[];
  posters: ImageInfo[];
}

/**
 * A US age rating. `rating` is null when TMDB has no US entry at all.
 * `releaseDate` is the "YYYY-MM-DD" date of the US release the rating came from
 * (movies only; TV content ratings carry no date), stored date-only so the
 * existing formatDate can consume it unchanged.
 */
export interface Certification {
  rating: string | null;
  releaseDate: string | null;
}

// --- C: temporary until B merges ---
// `Network` belongs to sub-project B's `src/lib/types/crew.ts`: B maps TMDB's
// `networks` onto `TvShowDetails`, so B owns the type. B's branch is not in this
// worktree, so C declares the identical shape from spec §3.2 here in order to
// compile. ON MERGE: DELETE this block. Every consumer (`NetworkRow`,
// `NetworkView`, `networks.ts`) imports `Network` from the `@/lib/types` barrel,
// never from this file, so they keep compiling against B's declaration with no
// edit. Leaving both in place would make the barrel export `Network` twice.
export interface Network {
  id: number;
  name: string;
  logoPath: string | null;
}
// --- end C temporary ---
```

- [ ] **Step 6: Add the barrel line**

In `src/lib/types/index.ts`, append one line at the end (no existing line changes):

```ts
export * from "./search";
export * from "./detail";
```

- [ ] **Step 7: Append the raw-type block**

At the **end** of `src/lib/tmdb/types.raw.ts` (after the existing `// --- search ---` block, whose last member is `RawSearchMultiResult`), append:

```ts
// --- C: detail depth ---

export interface RawKeyword {
  id: number;
  name: string;
}

/** GET /movie/{id}/keywords — movies nest the list under `keywords`. */
export interface RawMovieKeywords {
  id: number;
  keywords: RawKeyword[];
}

/** GET /tv/{id}/keywords — tv nests the same list under `results` instead. */
export interface RawTvKeywords {
  id: number;
  results: RawKeyword[];
}

/**
 * GET /{movie,tv,person}/{id}/external_ids. Every id is optional: TMDB omits or
 * nulls the services a given kind does not carry, and sends "" (not null) for
 * some person services, so the mapper treats empty strings as absent too.
 * Fields this app does not link to (wikidata, tvdb, freebase, tiktok, youtube)
 * are intentionally not declared.
 */
export interface RawExternalIds {
  id: number;
  imdb_id?: string | null;
  facebook_id?: string | null;
  instagram_id?: string | null;
  twitter_id?: string | null;
}

/** One entry of /{movie,tv}/{id}/images.{backdrops,posters} and of an episode's `stills`. */
export interface RawImage {
  file_path: string;
  width: number;
  height: number;
  aspect_ratio: number;
  vote_average: number;
  vote_count: number;
}

export interface RawImageList {
  id: number;
  backdrops: RawImage[];
  posters: RawImage[];
}

/** GET /tv/{id}/season/{n}/episode/{e}/images — episodes return `stills`, not backdrops/posters. */
export interface RawEpisodeImageList {
  id: number;
  stills: RawImage[];
}

/** GET /network/{id}. */
export interface RawNetwork {
  id: number;
  name: string;
  logo_path: string | null;
  origin_country: string;
  headquarters: string;
  homepage: string;
}

/** One entry of /movie/{id}/release_dates.results[].release_dates. `type` 3 is theatrical. */
export interface RawReleaseDate {
  certification: string;
  release_date: string;
  type: number;
}

export interface RawReleaseDateRegion {
  iso_3166_1: string;
  release_dates: RawReleaseDate[];
}

export interface RawReleaseDates {
  id: number;
  results: RawReleaseDateRegion[];
}

/** One entry of /tv/{id}/content_ratings.results. */
export interface RawContentRating {
  iso_3166_1: string;
  rating: string;
}

export interface RawContentRatings {
  id: number;
  results: RawContentRating[];
}
```

- [ ] **Step 8: Verify and commit**

Run: `npm run lint && npx tsc --noEmit && npm test -- --run`
Expected: all pass; `paths.test.ts` now has one more case.

```bash
git add src/lib/types/detail.ts src/lib/types/index.ts src/lib/tmdb/types.raw.ts src/app/paths.ts src/app/paths.test.ts
git commit -m "feat(types): detail-depth domain types, raw shapes and keyword/network paths"
```

---

### Task 2: `lib/tmdb/keywords.ts`

**Files:**
- Create: `src/lib/tmdb/keywords.ts`, `src/lib/tmdb/keywords.test.ts`, `src/lib/tmdb/__fixtures__/movie-keywords-969681.json`, `src/lib/tmdb/__fixtures__/tv-keywords-51025.json`, `src/lib/tmdb/__fixtures__/keyword-9715.json`

**Interfaces:**
- Consumes: `tmdbFetch` (`@/lib/tmdb/client`), `RawKeyword`/`RawMovieKeywords`/`RawTvKeywords` (`./types.raw`, Task 1), `Keyword` (`@/lib/types`, Task 1).
- Produces:
  ```ts
  // @/lib/tmdb/keywords
  export function mapKeyword(raw: RawKeyword): Keyword
  export async function getMovieKeywords(id: string | number): Promise<Keyword[]>
  export async function getTvKeywords(id: string | number): Promise<Keyword[]>
  export async function getKeyword(id: string | number): Promise<Keyword>
  ```

- [ ] **Step 1: Record the fixtures**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/movie/969681/keywords?api_key=$TMDB_API_KEY" > $F/movie-keywords-969681.json
curl -s "$TMBD_BASE_URL/tv/51025/keywords?api_key=$TMDB_API_KEY"    > $F/tv-keywords-51025.json
curl -s "$TMBD_BASE_URL/keyword/9715?api_key=$TMDB_API_KEY"         > $F/keyword-9715.json
grep -l "$TMDB_API_KEY" $F/movie-keywords-969681.json $F/tv-keywords-51025.json $F/keyword-9715.json && echo LEAK || echo "fixtures clean"
node -e '
const m=require("./src/lib/tmdb/__fixtures__/movie-keywords-969681.json");
const t=require("./src/lib/tmdb/__fixtures__/tv-keywords-51025.json");
const k=require("./src/lib/tmdb/__fixtures__/keyword-9715.json");
console.log("movie keywords:", m.keywords.length, "| tv keywords:", t.results.length, "| keyword:", k.id, k.name);
console.log("movie has 9715:", m.keywords.some(x=>x.id===9715));'
```
Expected: `fixtures clean`; movie keywords > 0 and `movie has 9715: true` (969681 is a superhero film); `keyword: 9715 superhero`. **`tv keywords: 0` is expected and correct** — TMDB has no keywords for series 51025; that empty list is precisely what proves the optional section renders nothing rather than crashing, and it is why `series-51025` gains no keyword row in Task 9's re-baseline.

- [ ] **Step 2: Write the failing test**

`src/lib/tmdb/keywords.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import movieKeywordsFixture from "./__fixtures__/movie-keywords-969681.json";
import tvKeywordsFixture from "./__fixtures__/tv-keywords-51025.json";
import keywordFixture from "./__fixtures__/keyword-9715.json";
import { getKeyword, getMovieKeywords, getTvKeywords, mapKeyword } from "@/lib/tmdb/keywords";
import type { RawKeyword, RawMovieKeywords, RawTvKeywords } from "@/lib/tmdb/types.raw";

const rawMovie = movieKeywordsFixture as RawMovieKeywords;
const rawTv = tvKeywordsFixture as RawTvKeywords;
const rawKeyword = keywordFixture as RawKeyword;

afterEach(() => vi.unstubAllGlobals());

function stubJson(body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapKeyword", () => {
  it("keeps only id and name", () => {
    expect(mapKeyword({ id: 9715, name: "superhero" })).toEqual({ id: 9715, name: "superhero" });
  });
});

describe("getMovieKeywords", () => {
  it("reads the `keywords` array of /movie/{id}/keywords", async () => {
    const fetchMock = stubJson(rawMovie);
    const keywords = await getMovieKeywords(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/keywords");
    expect(keywords).toHaveLength(rawMovie.keywords.length);
    expect(keywords.some((k) => k.id === 9715 && k.name === "superhero")).toBe(true);
  });
});

describe("getTvKeywords", () => {
  it("reads the `results` array of /tv/{id}/keywords, which is where tv puts the same list", async () => {
    const fetchMock = stubJson(rawTv);
    const keywords = await getTvKeywords(51025);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/keywords");
    expect(keywords).toEqual(rawTv.results.map((k) => ({ id: k.id, name: k.name })));
  });

  it("returns an empty array when TMDB has no keywords for the show", async () => {
    stubJson({ id: 51025, results: [] });
    await expect(getTvKeywords(51025)).resolves.toEqual([]);
  });
});

describe("getKeyword", () => {
  it("fetches /keyword/{id} and maps it", async () => {
    const fetchMock = stubJson(rawKeyword);
    const keyword = await getKeyword(9715);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/keyword/9715");
    expect(keyword).toEqual({ id: 9715, name: "superhero" });
  });

  it("lets a TMDB 404 surface as a TmdbError so the route can call notFound()", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }),
    );
    await expect(getKeyword(999999999)).rejects.toMatchObject({ name: "TmdbError", status: 404 });
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/keywords.test.ts`
Expected: FAIL — cannot find module `@/lib/tmdb/keywords`.

- [ ] **Step 4: Implement `keywords.ts`**

```ts
import { tmdbFetch } from "./client";
import type { RawKeyword, RawMovieKeywords, RawTvKeywords } from "./types.raw";
import type { Keyword } from "@/lib/types";

export function mapKeyword(raw: RawKeyword): Keyword {
  return { id: raw.id, name: raw.name };
}

/** Movies nest their keywords under `keywords`. Optional section: callers catch. */
export async function getMovieKeywords(id: string | number): Promise<Keyword[]> {
  const raw = await tmdbFetch<RawMovieKeywords>(`/movie/${id}/keywords`);
  return raw.keywords.map(mapKeyword);
}

/** Series nest the identical list under `results` — the only difference between the two endpoints. */
export async function getTvKeywords(id: string | number): Promise<Keyword[]> {
  const raw = await tmdbFetch<RawTvKeywords>(`/tv/${id}/keywords`);
  return raw.results.map(mapKeyword);
}

/** Required data for /keywords/[id]: a 404 here must reach the view as a TmdbError. */
export async function getKeyword(id: string | number): Promise<Keyword> {
  return mapKeyword(await tmdbFetch<RawKeyword>(`/keyword/${id}`));
}
```

- [ ] **Step 5: Run, expect pass; then verify and commit**

Run: `npm test -- --run src/lib/tmdb/keywords.test.ts && npm run lint && npx tsc --noEmit && npm test -- --run`
Expected: PASS.

```bash
git add src/lib/tmdb/keywords.ts src/lib/tmdb/keywords.test.ts \
  src/lib/tmdb/__fixtures__/movie-keywords-969681.json \
  src/lib/tmdb/__fixtures__/tv-keywords-51025.json \
  src/lib/tmdb/__fixtures__/keyword-9715.json
git commit -m "feat(tmdb): keywords module for movies, series and the keyword header"
```

---

### Task 3: `lib/tmdb/externalIds.ts`

**Files:**
- Create: `src/lib/tmdb/externalIds.ts`, `src/lib/tmdb/externalIds.test.ts`, `src/lib/tmdb/__fixtures__/movie-external-ids-969681.json`, `tv-external-ids-51025.json`, `person-external-ids-287.json`

**Interfaces:**
- Consumes: `tmdbFetch` (`@/lib/tmdb/client`), `RawExternalIds` (`./types.raw`, Task 1), `ExternalLinks` (`@/lib/types`, Task 1).
- Produces:
  ```ts
  // @/lib/tmdb/externalIds
  export function mapExternalLinks(raw: RawExternalIds, homepage?: string | null): ExternalLinks
  export async function getMovieExternalIds(id: string | number, homepage?: string | null): Promise<ExternalLinks>
  export async function getTvExternalIds(id: string | number, homepage?: string | null): Promise<ExternalLinks>
  export async function getPersonExternalIds(id: string | number): Promise<ExternalLinks>
  ```

The IMDb URL shape is decided from the id's own prefix (`nm…` → `/name/`, `tt…` → `/title/`), so no caller has to pass a "kind" and a person id can never be linked as a title.

- [ ] **Step 1: Record the fixtures**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/movie/969681/external_ids?api_key=$TMDB_API_KEY"  > $F/movie-external-ids-969681.json
curl -s "$TMBD_BASE_URL/tv/51025/external_ids?api_key=$TMDB_API_KEY"      > $F/tv-external-ids-51025.json
curl -s "$TMBD_BASE_URL/person/287/external_ids?api_key=$TMDB_API_KEY"    > $F/person-external-ids-287.json
grep -l "$TMDB_API_KEY" $F/movie-external-ids-969681.json $F/tv-external-ids-51025.json $F/person-external-ids-287.json && echo LEAK || echo "fixtures clean"
node -e '
for (const f of ["movie-external-ids-969681","tv-external-ids-51025","person-external-ids-287"]) {
  const j=require("./src/lib/tmdb/__fixtures__/"+f+".json");
  console.log(f, "imdb:", JSON.stringify(j.imdb_id), "fb:", JSON.stringify(j.facebook_id), "ig:", JSON.stringify(j.instagram_id), "tw:", JSON.stringify(j.twitter_id));
}'
```
Expected: `fixtures clean`; the movie has a non-null `imdb_id`, `facebook_id`, `instagram_id` and `twitter_id`; the series has an `imdb_id` with the three socials `null`; the person has an `imdb_id` starting with `nm` and `null`/`""` socials. Those three shapes are exactly the three branches the mapper has to handle.

- [ ] **Step 2: Write the failing test**

`src/lib/tmdb/externalIds.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import movieIdsFixture from "./__fixtures__/movie-external-ids-969681.json";
import tvIdsFixture from "./__fixtures__/tv-external-ids-51025.json";
import personIdsFixture from "./__fixtures__/person-external-ids-287.json";
import {
  getMovieExternalIds, getPersonExternalIds, getTvExternalIds, mapExternalLinks,
} from "@/lib/tmdb/externalIds";
import type { RawExternalIds } from "@/lib/tmdb/types.raw";

const rawMovie = movieIdsFixture as RawExternalIds;
const rawTv = tvIdsFixture as RawExternalIds;
const rawPerson = personIdsFixture as RawExternalIds;

afterEach(() => vi.unstubAllGlobals());

function stubJson(body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapExternalLinks", () => {
  it("builds full URLs for every service the title has", () => {
    const links = mapExternalLinks({
      id: 1, imdb_id: "tt22084616", facebook_id: "SpiderManMovie",
      instagram_id: "spidermanmovie", twitter_id: "SpiderManMovie",
    });
    expect(links).toEqual({
      imdb: "https://www.imdb.com/title/tt22084616",
      facebook: "https://www.facebook.com/SpiderManMovie",
      instagram: "https://www.instagram.com/spidermanmovie",
      twitter: "https://x.com/SpiderManMovie",
      homepage: null,
    });
  });

  it("routes an nm-prefixed imdb id to /name/ instead of /title/", () => {
    expect(mapExternalLinks({ id: 287, imdb_id: "nm0000093" }).imdb).toBe(
      "https://www.imdb.com/name/nm0000093",
    );
  });

  it("treats null, undefined and empty-string ids alike as absent", () => {
    expect(
      mapExternalLinks({ id: 1, imdb_id: null, facebook_id: "", instagram_id: "   ", twitter_id: undefined }),
    ).toEqual({ imdb: null, facebook: null, instagram: null, twitter: null, homepage: null });
  });

  it("passes a homepage through, and drops an empty one", () => {
    expect(mapExternalLinks({ id: 1 }, "https://example.com").homepage).toBe("https://example.com");
    expect(mapExternalLinks({ id: 1 }, "").homepage).toBeNull();
    expect(mapExternalLinks({ id: 1 }, null).homepage).toBeNull();
  });

  it("maps the recorded movie, series and person fixtures", () => {
    expect(mapExternalLinks(rawMovie).imdb).toBe(`https://www.imdb.com/title/${rawMovie.imdb_id}`);
    expect(mapExternalLinks(rawTv).imdb).toBe(`https://www.imdb.com/title/${rawTv.imdb_id}`);
    expect(mapExternalLinks(rawTv).facebook).toBeNull();
    expect(mapExternalLinks(rawPerson).imdb).toBe(`https://www.imdb.com/name/${rawPerson.imdb_id}`);
    expect(mapExternalLinks(rawPerson).twitter).toBeNull();
  });
});

describe("the getters", () => {
  it("fetch the movie endpoint and merge the homepage argument in", async () => {
    const fetchMock = stubJson(rawMovie);
    const links = await getMovieExternalIds(969681, "https://www.example-movie.com");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/external_ids");
    expect(links.homepage).toBe("https://www.example-movie.com");
    expect(links.imdb).toBe(`https://www.imdb.com/title/${rawMovie.imdb_id}`);
  });

  it("fetch the tv endpoint", async () => {
    const fetchMock = stubJson(rawTv);
    await getTvExternalIds(51025);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/external_ids");
  });

  it("fetch the person endpoint and never take a homepage (TMDB people have none)", async () => {
    const fetchMock = stubJson(rawPerson);
    const links = await getPersonExternalIds(287);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/person/287/external_ids");
    expect(links.homepage).toBeNull();
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/externalIds.test.ts`
Expected: FAIL — cannot find module `@/lib/tmdb/externalIds`.

- [ ] **Step 4: Implement `externalIds.ts`**

```ts
import { tmdbFetch } from "./client";
import type { RawExternalIds } from "./types.raw";
import type { ExternalLinks } from "@/lib/types";

const IMDB_BASE = "https://www.imdb.com";
const FACEBOOK_BASE = "https://www.facebook.com";
const INSTAGRAM_BASE = "https://www.instagram.com";
/** Twitter handles resolve on x.com; TMDB still calls the field twitter_id. */
const X_BASE = "https://x.com";

/** TMDB sends "" (not null) for some person services, so blank-after-trim counts as absent. */
function handle(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function serviceUrl(base: string, value: string | null | undefined): string | null {
  const id = handle(value);
  return id ? `${base}/${id}` : null;
}

/** "nm…" is a person, "tt…" a title — decided from the id itself so no caller passes a kind. */
function imdbUrl(value: string | null | undefined): string | null {
  const id = handle(value);
  if (!id) return null;
  return `${IMDB_BASE}/${id.startsWith("nm") ? "name" : "title"}/${id}`;
}

export function mapExternalLinks(
  raw: RawExternalIds,
  homepage: string | null = null,
): ExternalLinks {
  return {
    imdb: imdbUrl(raw.imdb_id),
    facebook: serviceUrl(FACEBOOK_BASE, raw.facebook_id),
    instagram: serviceUrl(INSTAGRAM_BASE, raw.instagram_id),
    twitter: serviceUrl(X_BASE, raw.twitter_id),
    homepage: handle(homepage),
  };
}

/** `homepage` comes from the already-fetched MovieDetails — TMDB does not repeat it here. */
export async function getMovieExternalIds(
  id: string | number,
  homepage: string | null = null,
): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/movie/${id}/external_ids`), homepage);
}

export async function getTvExternalIds(
  id: string | number,
  homepage: string | null = null,
): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/tv/${id}/external_ids`), homepage);
}

/** People have no homepage field in this app's Person type, so none is threaded through. */
export async function getPersonExternalIds(id: string | number): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/person/${id}/external_ids`));
}
```

- [ ] **Step 5: Run, expect pass; verify and commit**

Run: `npm test -- --run src/lib/tmdb/externalIds.test.ts && npm run lint && npx tsc --noEmit && npm test -- --run`
Expected: PASS.

```bash
git add src/lib/tmdb/externalIds.ts src/lib/tmdb/externalIds.test.ts \
  src/lib/tmdb/__fixtures__/movie-external-ids-969681.json \
  src/lib/tmdb/__fixtures__/tv-external-ids-51025.json \
  src/lib/tmdb/__fixtures__/person-external-ids-287.json
git commit -m "feat(tmdb): external ids mapped to ready-to-render links"
```

---

### Task 4: `certifications.ts`, `gallery.ts` and `networks.ts`

**Files:**
- Create: `src/lib/tmdb/certifications.ts`, `certifications.test.ts`, `src/lib/tmdb/gallery.ts`, `gallery.test.ts`, `src/lib/tmdb/networks.ts`, `networks.test.ts`, and the fixtures `movie-release-dates-969681.json`, `tv-content-ratings-51025.json`, `movie-images-969681.json`, `tv-images-51025.json`, `tv-episode-images-1399-1-1.json`, `network-213.json` under `src/lib/tmdb/__fixtures__/`

These three modules are one task because each is a single mapper plus one or two getters, they share one fixture-recording step, and a reviewer would accept or reject them together as "the remaining read-only TMDB modules".

**Interfaces:**
- Consumes: `tmdbFetch` (`@/lib/tmdb/client`); `RawReleaseDates`, `RawContentRatings`, `RawImage`, `RawImageList`, `RawEpisodeImageList`, `RawNetwork` (`./types.raw`, Task 1); `Certification`, `ImageInfo`, `MediaImages`, `Network` (`@/lib/types`, Task 1).
- Produces:
  ```ts
  // @/lib/tmdb/certifications
  export const CERTIFICATION_REGION = "US";
  export function mapMovieCertification(raw: RawReleaseDates): Certification
  export function mapTvContentRating(raw: RawContentRatings): Certification
  export async function getMovieCertification(id: string | number): Promise<Certification>
  export async function getTvContentRating(id: string | number): Promise<Certification>

  // @/lib/tmdb/gallery
  export const GALLERY_LIMIT = 12;
  export function mapImage(raw: RawImage): ImageInfo
  export function topImages(raws: RawImage[], limit?: number): ImageInfo[]
  export function mapMediaImages(raw: RawImageList): MediaImages
  export async function getMovieImages(id: string | number): Promise<MediaImages>
  export async function getTvImages(id: string | number): Promise<MediaImages>
  export async function getEpisodeImages(seriesId: string | number, seasonNumber: number, episodeNumber: number): Promise<ImageInfo[]>

  // @/lib/tmdb/networks
  export function mapNetwork(raw: RawNetwork): Network
  export async function getNetwork(id: string | number): Promise<Network>
  ```

`getEpisodeImages` returns `ImageInfo[]`, not `MediaImages`: TMDB's episode images endpoint returns a single `stills` array, and forcing it into `{ backdrops, posters }` would invent an empty `posters` list that no caller wants. Recorded as a deviation in Self-review.

- [ ] **Step 1: Record the fixtures**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/movie/969681/release_dates?api_key=$TMDB_API_KEY"        > $F/movie-release-dates-969681.json
curl -s "$TMBD_BASE_URL/tv/51025/content_ratings?api_key=$TMDB_API_KEY"          > $F/tv-content-ratings-51025.json
curl -s "$TMBD_BASE_URL/movie/969681/images?api_key=$TMDB_API_KEY"               > $F/movie-images-969681.json
curl -s "$TMBD_BASE_URL/tv/51025/images?api_key=$TMDB_API_KEY"                   > $F/tv-images-51025.json
curl -s "$TMBD_BASE_URL/tv/1399/season/1/episode/1/images?api_key=$TMDB_API_KEY" > $F/tv-episode-images-1399-1-1.json
curl -s "$TMBD_BASE_URL/network/213?api_key=$TMDB_API_KEY"                       > $F/network-213.json
grep -l "$TMDB_API_KEY" $F/movie-release-dates-969681.json $F/tv-content-ratings-51025.json \
  $F/movie-images-969681.json $F/tv-images-51025.json $F/tv-episode-images-1399-1-1.json $F/network-213.json \
  && echo LEAK || echo "fixtures clean"
node -e '
const F="./src/lib/tmdb/__fixtures__/";
const rd=require(F+"movie-release-dates-969681.json");
const us=rd.results.find(r=>r.iso_3166_1==="US");
console.log("US release entries:", us ? us.release_dates.length : 0,
  "| theatrical:", us ? JSON.stringify(us.release_dates.find(e=>e.type===3)) : "none");
const cr=require(F+"tv-content-ratings-51025.json");
console.log("US content rating:", JSON.stringify(cr.results.find(r=>r.iso_3166_1==="US")));
const mi=require(F+"movie-images-969681.json"), ti=require(F+"tv-images-51025.json"), ei=require(F+"tv-episode-images-1399-1-1.json");
console.log("movie images:", mi.backdrops.length, "backdrops /", mi.posters.length, "posters");
console.log("tv images:", ti.backdrops.length, "backdrops /", ti.posters.length, "posters");
console.log("episode stills:", ei.stills.length);
const nw=require(F+"network-213.json");
console.log("network:", nw.id, nw.name, nw.logo_path);'
```
Expected: `fixtures clean`; a US release-dates entry with a `type: 3` theatrical row carrying a `certification` (e.g. `PG-13`); a US content rating for 51025 (e.g. `NR`); movie backdrops/posters well above `GALLERY_LIMIT` (so the cap and sort are actually exercised) and tv backdrops above 0; episode stills above 0; `network: 213 Netflix /<path>.png`.

- [ ] **Step 2: Write the failing certification test**

`src/lib/tmdb/certifications.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import releaseDatesFixture from "./__fixtures__/movie-release-dates-969681.json";
import contentRatingsFixture from "./__fixtures__/tv-content-ratings-51025.json";
import {
  CERTIFICATION_REGION, getMovieCertification, getTvContentRating,
  mapMovieCertification, mapTvContentRating,
} from "@/lib/tmdb/certifications";
import type { RawContentRatings, RawReleaseDates } from "@/lib/tmdb/types.raw";

const rawReleaseDates = releaseDatesFixture as RawReleaseDates;
const rawContentRatings = contentRatingsFixture as RawContentRatings;

afterEach(() => vi.unstubAllGlobals());

function stubJson(body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapMovieCertification", () => {
  it("pins the region to US", () => {
    expect(CERTIFICATION_REGION).toBe("US");
  });

  it("prefers the theatrical (type 3) US entry and stores a date-only release date", () => {
    const raw: RawReleaseDates = {
      id: 1,
      results: [
        { iso_3166_1: "GB", release_dates: [{ certification: "12A", release_date: "2026-07-25T00:00:00.000Z", type: 3 }] },
        {
          iso_3166_1: "US",
          release_dates: [
            { certification: "PG-13", release_date: "2026-07-27T00:00:00.000Z", type: 1 },
            { certification: "PG-13", release_date: "2026-07-31T00:00:00.000Z", type: 3 },
          ],
        },
      ],
    };
    expect(mapMovieCertification(raw)).toEqual({ rating: "PG-13", releaseDate: "2026-07-31" });
  });

  it("falls back to the first US entry that carries a certification when there is no theatrical row", () => {
    const raw: RawReleaseDates = {
      id: 1,
      results: [
        {
          iso_3166_1: "US",
          release_dates: [
            { certification: "", release_date: "2026-01-01T00:00:00.000Z", type: 1 },
            { certification: "R", release_date: "2026-02-02T00:00:00.000Z", type: 4 },
          ],
        },
      ],
    };
    expect(mapMovieCertification(raw)).toEqual({ rating: "R", releaseDate: "2026-02-02" });
  });

  it("returns nulls when there is no US region or no certification at all", () => {
    expect(mapMovieCertification({ id: 1, results: [] })).toEqual({ rating: null, releaseDate: null });
    expect(
      mapMovieCertification({
        id: 1,
        results: [{ iso_3166_1: "US", release_dates: [{ certification: "  ", release_date: "2026-01-01T00:00:00.000Z", type: 3 }] }],
      }),
    ).toEqual({ rating: null, releaseDate: null });
  });

  it("maps the recorded fixture to a non-empty US rating", () => {
    const certification = mapMovieCertification(rawReleaseDates);
    expect(certification.rating).toBeTruthy();
    expect(certification.releaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("mapTvContentRating", () => {
  it("reads the US rating and never carries a date", () => {
    expect(
      mapTvContentRating({ id: 1, results: [{ iso_3166_1: "DE", rating: "16" }, { iso_3166_1: "US", rating: "TV-MA" }] }),
    ).toEqual({ rating: "TV-MA", releaseDate: null });
  });

  it("returns nulls when there is no US entry or it is blank", () => {
    expect(mapTvContentRating({ id: 1, results: [{ iso_3166_1: "DE", rating: "16" }] })).toEqual({
      rating: null, releaseDate: null,
    });
    expect(mapTvContentRating({ id: 1, results: [{ iso_3166_1: "US", rating: "" }] })).toEqual({
      rating: null, releaseDate: null,
    });
  });

  it("maps the recorded fixture", () => {
    expect(mapTvContentRating(rawContentRatings).rating).toBe(
      rawContentRatings.results.find((r) => r.iso_3166_1 === "US")?.rating ?? null,
    );
  });
});

describe("the getters", () => {
  it("hit /movie/{id}/release_dates and /tv/{id}/content_ratings", async () => {
    const movieFetch = stubJson(rawReleaseDates);
    await getMovieCertification(969681);
    expect(String(movieFetch.mock.calls[0][0])).toContain("/movie/969681/release_dates");

    const tvFetch = stubJson(rawContentRatings);
    await getTvContentRating(51025);
    expect(String(tvFetch.mock.calls[0][0])).toContain("/tv/51025/content_ratings");
  });
});
```

- [ ] **Step 3: Write the failing gallery and networks tests**

`src/lib/tmdb/gallery.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import movieImagesFixture from "./__fixtures__/movie-images-969681.json";
import tvImagesFixture from "./__fixtures__/tv-images-51025.json";
import episodeImagesFixture from "./__fixtures__/tv-episode-images-1399-1-1.json";
import {
  GALLERY_LIMIT, getEpisodeImages, getMovieImages, getTvImages, mapImage, mapMediaImages, topImages,
} from "@/lib/tmdb/gallery";
import type { RawEpisodeImageList, RawImage, RawImageList } from "@/lib/tmdb/types.raw";

const rawMovieImages = movieImagesFixture as RawImageList;
const rawTvImages = tvImagesFixture as RawImageList;
const rawEpisodeImages = episodeImagesFixture as RawEpisodeImageList;

afterEach(() => vi.unstubAllGlobals());

function image(over: Partial<RawImage> = {}): RawImage {
  return {
    file_path: "/a.jpg", width: 1920, height: 1080, aspect_ratio: 1.778,
    vote_average: 5, vote_count: 1, ...over,
  };
}

function stubJson(body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapImage", () => {
  it("renames TMDB's snake_case fields and drops the vote fields the UI never shows", () => {
    expect(mapImage(image({ file_path: "/x.jpg", width: 3840, height: 2160, aspect_ratio: 1.778 }))).toEqual({
      path: "/x.jpg", width: 3840, height: 2160, aspectRatio: 1.778,
    });
  });
});

describe("topImages", () => {
  it("sorts by vote_count descending", () => {
    const result = topImages([
      image({ file_path: "/low.jpg", vote_count: 1 }),
      image({ file_path: "/high.jpg", vote_count: 40 }),
      image({ file_path: "/mid.jpg", vote_count: 12 }),
    ]);
    expect(result.map((i) => i.path)).toEqual(["/high.jpg", "/mid.jpg", "/low.jpg"]);
  });

  it("caps at GALLERY_LIMIT and does not mutate its input", () => {
    expect(GALLERY_LIMIT).toBe(12);
    const input = Array.from({ length: 30 }, (_, i) => image({ file_path: `/${i}.jpg`, vote_count: i }));
    const snapshot = input.map((i) => i.file_path);
    const result = topImages(input);
    expect(result).toHaveLength(GALLERY_LIMIT);
    expect(result[0].path).toBe("/29.jpg");
    expect(input.map((i) => i.file_path)).toEqual(snapshot);
  });

  it("honours an explicit smaller limit and copes with an empty list", () => {
    expect(topImages([image(), image()], 1)).toHaveLength(1);
    expect(topImages([])).toEqual([]);
  });
});

describe("mapMediaImages", () => {
  it("caps and sorts both lists of the recorded movie fixture", () => {
    const images = mapMediaImages(rawMovieImages);
    expect(images.backdrops.length).toBeLessThanOrEqual(GALLERY_LIMIT);
    expect(images.posters.length).toBeLessThanOrEqual(GALLERY_LIMIT);
    expect(images.backdrops.length).toBeGreaterThan(0);
    expect(images.backdrops[0].path).toBe(
      [...rawMovieImages.backdrops].sort((a, b) => b.vote_count - a.vote_count)[0].file_path,
    );
  });

  it("maps a series fixture with fewer images than the cap", () => {
    const images = mapMediaImages(rawTvImages);
    expect(images.backdrops).toHaveLength(Math.min(rawTvImages.backdrops.length, GALLERY_LIMIT));
  });
});

describe("the getters", () => {
  it("fetch /movie/{id}/images", async () => {
    const fetchMock = stubJson(rawMovieImages);
    const images = await getMovieImages(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/images");
    expect(images.backdrops.length).toBeGreaterThan(0);
  });

  it("fetch /tv/{id}/images", async () => {
    const fetchMock = stubJson(rawTvImages);
    await getTvImages(51025);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/images");
  });

  it("fetch an episode's stills and return them as a flat, capped list", async () => {
    const fetchMock = stubJson(rawEpisodeImages);
    const stills = await getEpisodeImages(1399, 1, 1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/1399/season/1/episode/1/images");
    expect(stills.length).toBe(Math.min(rawEpisodeImages.stills.length, GALLERY_LIMIT));
    expect(stills[0].path).toBe(
      [...rawEpisodeImages.stills].sort((a, b) => b.vote_count - a.vote_count)[0].file_path,
    );
  });
});
```

`src/lib/tmdb/networks.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import networkFixture from "./__fixtures__/network-213.json";
import { getNetwork, mapNetwork } from "@/lib/tmdb/networks";
import type { RawNetwork } from "@/lib/tmdb/types.raw";

const rawNetwork = networkFixture as RawNetwork;

afterEach(() => vi.unstubAllGlobals());

describe("mapNetwork", () => {
  it("keeps id, name and logo path and drops the fields no view uses", () => {
    expect(mapNetwork(rawNetwork)).toEqual({
      id: rawNetwork.id, name: rawNetwork.name, logoPath: rawNetwork.logo_path,
    });
  });

  it("keeps a null logo path as null so the row can fall back to the name", () => {
    expect(mapNetwork({ ...rawNetwork, logo_path: null }).logoPath).toBeNull();
  });
});

describe("getNetwork", () => {
  it("fetches /network/{id}", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawNetwork });
    vi.stubGlobal("fetch", fetchMock);
    const network = await getNetwork(213);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/network/213");
    expect(network.name).toBe(rawNetwork.name);
  });

  it("lets a TMDB 404 surface as a TmdbError so the route can call notFound()", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }));
    await expect(getNetwork(999999999)).rejects.toMatchObject({ name: "TmdbError", status: 404 });
  });
});
```

- [ ] **Step 4: Run all three, expect failure**

Run: `npm test -- --run src/lib/tmdb/certifications.test.ts src/lib/tmdb/gallery.test.ts src/lib/tmdb/networks.test.ts`
Expected: FAIL — three "cannot find module" errors.

- [ ] **Step 5: Implement `certifications.ts`**

```ts
import { tmdbFetch } from "./client";
import type { RawContentRatings, RawReleaseDates } from "./types.raw";
import type { Certification } from "@/lib/types";

/** The only region this app surfaces, matching providers.ts's PROVIDER_REGION. */
export const CERTIFICATION_REGION = "US";

/** TMDB release type 3 is the theatrical release — the rating audiences recognise. */
const THEATRICAL_RELEASE_TYPE = 3;

export function mapMovieCertification(raw: RawReleaseDates): Certification {
  const region = raw.results.find((r) => r.iso_3166_1 === CERTIFICATION_REGION);
  const rated = (region?.release_dates ?? []).filter((entry) => entry.certification.trim() !== "");
  if (rated.length === 0) return { rating: null, releaseDate: null };

  const chosen = rated.find((entry) => entry.type === THEATRICAL_RELEASE_TYPE) ?? rated[0];
  return {
    rating: chosen.certification.trim(),
    // TMDB sends a full ISO timestamp; keep the date part only so formatDate can read it.
    releaseDate: chosen.release_date.slice(0, 10),
  };
}

export function mapTvContentRating(raw: RawContentRatings): Certification {
  const rating = raw.results.find((r) => r.iso_3166_1 === CERTIFICATION_REGION)?.rating.trim();
  return { rating: rating ? rating : null, releaseDate: null };
}

export async function getMovieCertification(id: string | number): Promise<Certification> {
  return mapMovieCertification(await tmdbFetch<RawReleaseDates>(`/movie/${id}/release_dates`));
}

export async function getTvContentRating(id: string | number): Promise<Certification> {
  return mapTvContentRating(await tmdbFetch<RawContentRatings>(`/tv/${id}/content_ratings`));
}
```

- [ ] **Step 6: Implement `gallery.ts`**

```ts
import { tmdbFetch } from "./client";
import type { RawEpisodeImageList, RawImage, RawImageList } from "./types.raw";
import type { ImageInfo, MediaImages } from "@/lib/types";

/**
 * Per-list cap (spec §3.2). TMDB returns several hundred posters for a popular
 * title; twelve keeps the gallery one scrollable row and the RSC payload small.
 */
export const GALLERY_LIMIT = 12;

export function mapImage(raw: RawImage): ImageInfo {
  return {
    path: raw.file_path,
    width: raw.width,
    height: raw.height,
    aspectRatio: raw.aspect_ratio,
  };
}

/**
 * Most-voted first, then capped. TMDB's own order mixes upload time and votes and
 * puts low-quality fan art first as often as not. Sorts a copy, never the caller's
 * array; Array.prototype.sort is stable, so equal vote counts keep TMDB's order.
 */
export function topImages(raws: RawImage[], limit: number = GALLERY_LIMIT): ImageInfo[] {
  return [...raws]
    .sort((a, b) => b.vote_count - a.vote_count)
    .slice(0, limit)
    .map(mapImage);
}

export function mapMediaImages(raw: RawImageList): MediaImages {
  return { backdrops: topImages(raw.backdrops), posters: topImages(raw.posters) };
}

export async function getMovieImages(id: string | number): Promise<MediaImages> {
  return mapMediaImages(await tmdbFetch<RawImageList>(`/movie/${id}/images`));
}

export async function getTvImages(id: string | number): Promise<MediaImages> {
  return mapMediaImages(await tmdbFetch<RawImageList>(`/tv/${id}/images`));
}

/** Episodes have a single `stills` list, so this returns a flat ImageInfo[] rather than MediaImages. */
export async function getEpisodeImages(
  seriesId: string | number,
  seasonNumber: number,
  episodeNumber: number,
): Promise<ImageInfo[]> {
  const raw = await tmdbFetch<RawEpisodeImageList>(
    `/tv/${seriesId}/season/${seasonNumber}/episode/${episodeNumber}/images`,
  );
  return topImages(raw.stills);
}
```

- [ ] **Step 7: Implement `networks.ts`**

```ts
import { tmdbFetch } from "./client";
import type { RawNetwork } from "./types.raw";
import type { Network } from "@/lib/types";

export function mapNetwork(raw: RawNetwork): Network {
  return { id: raw.id, name: raw.name, logoPath: raw.logo_path };
}

/** Required data for /networks/[id]: a 404 here must reach the view as a TmdbError. */
export async function getNetwork(id: string | number): Promise<Network> {
  return mapNetwork(await tmdbFetch<RawNetwork>(`/network/${id}`));
}
```

- [ ] **Step 8: Run, expect pass; verify and commit**

Run: `npm test -- --run src/lib/tmdb/certifications.test.ts src/lib/tmdb/gallery.test.ts src/lib/tmdb/networks.test.ts && npm run lint && npx tsc --noEmit && npm test -- --run`
Expected: PASS.

```bash
git add src/lib/tmdb/certifications.ts src/lib/tmdb/certifications.test.ts \
  src/lib/tmdb/gallery.ts src/lib/tmdb/gallery.test.ts \
  src/lib/tmdb/networks.ts src/lib/tmdb/networks.test.ts \
  src/lib/tmdb/__fixtures__/movie-release-dates-969681.json \
  src/lib/tmdb/__fixtures__/tv-content-ratings-51025.json \
  src/lib/tmdb/__fixtures__/movie-images-969681.json \
  src/lib/tmdb/__fixtures__/tv-images-51025.json \
  src/lib/tmdb/__fixtures__/tv-episode-images-1399-1-1.json \
  src/lib/tmdb/__fixtures__/network-213.json
git commit -m "feat(tmdb): US certification, image gallery and network modules"
```

---

### Task 5: `KeywordChips`, `ExternalLinks`, `CertificationBadge`, `NetworkRow`

**Files:**
- Create: `src/features/common/KeywordChips.tsx`, `KeywordChips.test.tsx`, `src/features/common/ExternalLinks.tsx`, `ExternalLinks.test.tsx`, `src/features/common/CertificationBadge.tsx`, `CertificationBadge.test.tsx`, `src/features/series/NetworkRow.tsx`, `NetworkRow.test.tsx`

Four small, synchronous, presentational components with no fetching — one task, because each is a handful of lines and a reviewer judges them as one "detail chrome" deliverable.

**Interfaces:**
- Consumes: `paths` (`@/app/paths`, Task 1); `Keyword`, `ExternalLinks as ExternalLinksData`, `Certification`, `Network`, `MediaType` (`@/lib/types`, Task 1); `logoUrl` (`@/lib/tmdb/images`); `formatDate` (`@/lib/utils`); `Heading` (`@/components/Heading`); `Chip` (`@heroui/react`).
- Produces:
  ```tsx
  <KeywordChips keywords={Keyword[]} mediaType={MediaType} />   // default export, renders null when empty
  <ExternalLinks links={ExternalLinksData} name={string} />      // default export, renders null when every field is null
  <CertificationBadge certification={Certification} />           // default export, renders null when rating is null
  <NetworkRow networks={Network[]} />                            // default export, renders null when empty
  ```

**Before writing `CertificationBadge`:** run `mcp__heroui-react__get_component_docs(["Chip"])` and follow it. The v3 API used below is `<Chip size="sm" variant="secondary">text</Chip>` — compound component, plain-text children auto-wrapped in `Chip.Label`, props limited to `children`/`className`/`color`/`variant`/`size`; anything else (the `title` tooltip) goes on a wrapping element. Do not add HeroUI props from memory.

- [ ] **Step 1: Write the failing tests**

`src/features/common/KeywordChips.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import KeywordChips from "@/features/common/KeywordChips";
import type { Keyword } from "@/lib/types";

const keywords: Keyword[] = [
  { id: 9715, name: "superhero" },
  { id: 9717, name: "based on comic" },
];

describe("KeywordChips", () => {
  it("renders nothing when there are no keywords", () => {
    const { container } = render(<KeywordChips keywords={[]} mediaType="movie" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a heading and one link per keyword, pointing at the movie keyword route", () => {
    render(<KeywordChips keywords={keywords} mediaType="movie" />);
    expect(screen.getByRole("heading", { name: "Keywords" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "superhero" })).toHaveAttribute("href", "/keywords/9715");
    expect(screen.getByRole("link", { name: "based on comic" })).toHaveAttribute("href", "/keywords/9717");
  });

  it("carries ?type=tv for a series so the keyword page lists series", () => {
    render(<KeywordChips keywords={keywords} mediaType="tv" />);
    expect(screen.getByRole("link", { name: "superhero" })).toHaveAttribute("href", "/keywords/9715?type=tv");
  });
});
```

`src/features/common/ExternalLinks.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import ExternalLinks from "@/features/common/ExternalLinks";
import type { ExternalLinks as ExternalLinksData } from "@/lib/types";

const empty: ExternalLinksData = {
  imdb: null, facebook: null, instagram: null, twitter: null, homepage: null,
};

describe("ExternalLinks", () => {
  it("renders nothing when every link is null", () => {
    const { container } = render(<ExternalLinks links={empty} name="Dune" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders only the services that are present, each labelled and opening in a new tab", () => {
    render(
      <ExternalLinks
        links={{ ...empty, imdb: "https://www.imdb.com/title/tt1", instagram: "https://www.instagram.com/dune" }}
        name="Dune"
      />,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    const imdb = screen.getByRole("link", { name: "Dune on IMDb" });
    expect(imdb).toHaveAttribute("href", "https://www.imdb.com/title/tt1");
    expect(imdb).toHaveAttribute("target", "_blank");
    expect(imdb).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Dune on Instagram" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Facebook/ })).not.toBeInTheDocument();
  });

  it("labels a homepage as the official site rather than 'on Official site'", () => {
    render(<ExternalLinks links={{ ...empty, homepage: "https://dune.com" }} name="Dune" />);
    expect(screen.getByRole("link", { name: "Dune official site" })).toHaveAttribute("href", "https://dune.com");
  });

  it("keeps the fixed service order regardless of which ones are present", () => {
    render(
      <ExternalLinks
        links={{
          imdb: "https://www.imdb.com/title/tt1",
          facebook: "https://www.facebook.com/d",
          instagram: "https://www.instagram.com/d",
          twitter: "https://x.com/d",
          homepage: "https://dune.com",
        }}
        name="Dune"
      />,
    );
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "https://www.imdb.com/title/tt1",
      "https://www.facebook.com/d",
      "https://www.instagram.com/d",
      "https://x.com/d",
      "https://dune.com",
    ]);
  });
});
```

`src/features/common/CertificationBadge.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import CertificationBadge from "@/features/common/CertificationBadge";

describe("CertificationBadge", () => {
  it("renders nothing without a rating", () => {
    const { container } = render(<CertificationBadge certification={{ rating: null, releaseDate: null }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the rating text and explains the region in a title", () => {
    render(<CertificationBadge certification={{ rating: "PG-13", releaseDate: null }} />);
    expect(screen.getByText("PG-13")).toBeInTheDocument();
    expect(screen.getByTitle("US certification")).toBeInTheDocument();
  });

  it("adds the US release date to the title when the mapper found one", () => {
    render(<CertificationBadge certification={{ rating: "PG-13", releaseDate: "2026-07-31" }} />);
    expect(screen.getByTitle("US certification, released July 31, 2026")).toBeInTheDocument();
  });

  it("still renders when the date is unparsable, without an empty date fragment", () => {
    render(<CertificationBadge certification={{ rating: "TV-MA", releaseDate: "not-a-date" }} />);
    expect(screen.getByTitle("US certification")).toBeInTheDocument();
  });
});
```

`src/features/series/NetworkRow.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import NetworkRow from "@/features/series/NetworkRow";
import type { Network } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const netflix: Network = { id: 213, name: "Netflix", logoPath: "/netflix.png" };

describe("NetworkRow", () => {
  it("renders nothing without networks", () => {
    const { container } = render(<NetworkRow networks={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links each network's logo to its network page", () => {
    render(<NetworkRow networks={[netflix]} />);
    const link = screen.getByRole("link", { name: "Netflix" });
    expect(link).toHaveAttribute("href", "/networks/213");
    expect(screen.getByRole("img", { name: "Netflix" })).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/w185/netflix.png",
    );
  });

  it("falls back to the name when a network has no logo", () => {
    render(<NetworkRow networks={[{ id: 7, name: "No Logo TV", logoPath: null }]} />);
    const link = screen.getByRole("link", { name: "No Logo TV" });
    expect(link).toHaveAttribute("href", "/networks/7");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("renders every network in order", () => {
    render(<NetworkRow networks={[netflix, { id: 49, name: "HBO", logoPath: null }]} />);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/networks/213", "/networks/49",
    ]);
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/common/KeywordChips.test.tsx src/features/common/ExternalLinks.test.tsx src/features/common/CertificationBadge.test.tsx src/features/series/NetworkRow.test.tsx`
Expected: FAIL — four "cannot find module" errors.

- [ ] **Step 3: Implement `KeywordChips.tsx`**

```tsx
import React from "react";
import Link from "next/link";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import type { Keyword, MediaType } from "@/lib/types";

/** Same pill styling as GenreChips, so the two chip rows on a detail page match. */
const CHIP_CLASSES =
  "rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/70 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white/90";

function KeywordChips({ keywords, mediaType }: { keywords: Keyword[]; mediaType: MediaType }) {
  if (keywords.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Keywords</Heading>
      <ul className="flex flex-wrap gap-2">
        {keywords.map((keyword) => (
          <li key={keyword.id}>
            <Link href={paths.keyword(keyword.id, { type: mediaType })} className={CHIP_CLASSES}>
              {keyword.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default KeywordChips;
```

- [ ] **Step 4: Implement `ExternalLinks.tsx`**

```tsx
import React from "react";
import { FaFacebookF, FaGlobe, FaImdb, FaInstagram, FaXTwitter } from "react-icons/fa6";
import type { ExternalLinks as ExternalLinksData } from "@/lib/types";

const ICON_CLASSES =
  "flex h-9 w-9 items-center justify-center rounded-full bg-[#27272a] text-white/70 transition-colors hover:bg-[#3f3f46] hover:text-white";

interface Service {
  key: keyof ExternalLinksData;
  label: string;
  icon: React.ReactNode;
}

/** Fixed order, so a title with every service always renders the same row. */
const SERVICES: Service[] = [
  { key: "imdb", label: "IMDb", icon: <FaImdb size="18" /> },
  { key: "facebook", label: "Facebook", icon: <FaFacebookF size="16" /> },
  { key: "instagram", label: "Instagram", icon: <FaInstagram size="16" /> },
  { key: "twitter", label: "X", icon: <FaXTwitter size="16" /> },
  { key: "homepage", label: "Official site", icon: <FaGlobe size="16" /> },
];

function accessibleLabel(service: Service, name: string): string {
  return service.key === "homepage" ? `${name} official site` : `${name} on ${service.label}`;
}

function ExternalLinks({ links, name }: { links: ExternalLinksData; name: string }) {
  const present = SERVICES.filter((service) => links[service.key] !== null);
  if (present.length === 0) return null;

  return (
    <ul className="flex flex-wrap items-center gap-2">
      {present.map((service) => (
        <li key={service.key}>
          <a
            href={links[service.key] as string}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={accessibleLabel(service, name)}
            className={ICON_CLASSES}
          >
            {service.icon}
          </a>
        </li>
      ))}
    </ul>
  );
}

export default ExternalLinks;
```
The `as string` cast is safe by construction: `present` only keeps services whose value is not `null`, and `ExternalLinks`'s fields are `string | null`.

- [ ] **Step 5: Implement `CertificationBadge.tsx`**

```tsx
import React from "react";
import { Chip } from "@heroui/react";
import { formatDate } from "@/lib/utils";
import type { Certification } from "@/lib/types";

function CertificationBadge({ certification }: { certification: Certification }) {
  const { rating, releaseDate } = certification;
  if (!rating) return null;

  // formatDate returns null for an empty or unparsable date, which collapses the
  // title back to the plain region sentence rather than "released null".
  const released = formatDate(releaseDate);
  const title = released ? `US certification, released ${released}` : "US certification";

  return (
    // HeroUI v3's Chip documents only children/className/color/variant/size, so the
    // tooltip text lives on a wrapping span rather than being passed to the Chip.
    <span title={title} className="inline-flex">
      <Chip size="sm" variant="secondary">
        {rating}
      </Chip>
    </span>
  );
}

export default CertificationBadge;
```

- [ ] **Step 6: Implement `NetworkRow.tsx`**

```tsx
import React from "react";
import Image from "next/image";
import Link from "next/link";
import { paths } from "@/app/paths";
import { logoUrl } from "@/lib/tmdb/images";
import type { Network } from "@/lib/types";

function NetworkRow({ networks }: { networks: Network[] }) {
  if (networks.length === 0) return null;

  return (
    <ul className="flex flex-wrap items-center gap-3">
      {networks.map((network) => {
        const src = logoUrl(network.logoPath, "w185");
        return (
          <li key={network.id}>
            <Link
              href={paths.network(network.id)}
              aria-label={network.name}
              className="flex h-10 items-center gap-2 rounded-[10px] bg-[#27272a] px-3 transition-colors hover:bg-[#3f3f46]"
            >
              {src ? (
                <Image
                  width={96}
                  height={24}
                  alt={network.name}
                  className="h-5 w-auto object-contain"
                  src={src}
                />
              ) : (
                <span className="text-sm text-white/80">{network.name}</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default NetworkRow;
```
The `aria-label` on the link gives the accessible name in both branches (logo `alt` and the fallback text would otherwise disagree), which is what the test asserts.

- [ ] **Step 7: Run, expect pass; verify and commit**

Run: `npm test -- --run src/features/common/KeywordChips.test.tsx src/features/common/ExternalLinks.test.tsx src/features/common/CertificationBadge.test.tsx src/features/series/NetworkRow.test.tsx && npm run lint && npx tsc --noEmit && npm test -- --run`
Expected: PASS.

```bash
git add src/features/common/KeywordChips.tsx src/features/common/KeywordChips.test.tsx \
  src/features/common/ExternalLinks.tsx src/features/common/ExternalLinks.test.tsx \
  src/features/common/CertificationBadge.tsx src/features/common/CertificationBadge.test.tsx \
  src/features/series/NetworkRow.tsx src/features/series/NetworkRow.test.tsx
git commit -m "feat(detail): keyword chips, external links, certification badge, network row"
```

---

### Task 6: `Lightbox` (client) and `ImageGallery` (server shell)

**Files:**
- Create: `src/features/common/Lightbox.tsx`, `Lightbox.test.tsx`, `src/features/common/ImageGallery.tsx`, `ImageGallery.test.tsx`

**Interfaces:**
- Consumes: `ImageInfo` (`@/lib/types`, Task 1), `backdropUrl` (`@/lib/tmdb/images`), `Heading` (`@/components/Heading`), `Modal` (`@heroui/react`).
- Produces:
  ```tsx
  // @/features/common/Lightbox  ("use client")
  export function stepIndex(current: number, delta: number, length: number): number
  export default function Lightbox({ images, title }: { images: ImageInfo[]; title: string }): JSX.Element | null

  // @/features/common/ImageGallery  (server-safe)
  export default function ImageGallery({ images, title, heading }: { images: ImageInfo[]; title: string; heading?: string }): JSX.Element | null
  ```

**Before writing the overlay:** run `mcp__heroui-react__get_component_docs(["Modal"])` and follow it. The v3 API used below — the controlled `Modal.Backdrop isOpen onOpenChange` form with no `<Modal>` wrapper, `Modal.Container placement/size`, `Modal.Dialog aria-label`, `Modal.Header`/`Body`/`Footer`, and a custom-styled `Modal.CloseTrigger` — is what the docs' "Controlled State" example and the app's existing `VideoItem.tsx` use. Do not write v3 API from memory.

**Why `Lightbox` owns the thumbnails:** opening at a clicked index needs client state, so the thumbnail row and the overlay are one client component. `ImageGallery` stays a server-safe shell that owns the section chrome (heading, empty guard) — the split the spec asks for, with the interactive half drawn on the client side of the boundary.

**Deviation from spec §3.5 (recorded in Self-review):** the thumbnail strip is a plain `overflow-x-auto` flex row, not `components/Swiper.tsx`. That component is a full-bleed coverflow carousel of `Billboard`s typed `medias: MediaSummary[]`; making it render image thumbnails would mean rewriting a shared file this sub-project does not own. `CastRow` already establishes the `-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 scrollbar-none` pattern for exactly this, and the gallery reuses it.

- [ ] **Step 1: Write the failing `Lightbox` test**

`src/features/common/Lightbox.test.tsx`:
```tsx
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Lightbox, { stepIndex } from "@/features/common/Lightbox";
import type { ImageInfo } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

// HeroUI v3's Modal renders through React Aria's overlay portal, which needs
// window.matchMedia and ResizeObserver — jsdom implements neither. The real
// overlay (including Escape-to-close and the focus trap) is covered in a real
// browser by behavior check 31; this stand-in keeps Lightbox's own logic — which
// image opens, arrow stepping and wrap-around, the counter, the alt text — under
// unit test.
vi.mock("@heroui/react", () => {
  type P = { children?: ReactNode; isOpen?: boolean; "aria-label"?: string };
  const Backdrop = ({ isOpen, children }: P) => (isOpen ? <div>{children}</div> : null);
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  const Dialog = ({ children, ...rest }: P) => (
    <div role="dialog" aria-label={rest["aria-label"]}>
      {children}
    </div>
  );
  const CloseTrigger = ({ children }: P) => (
    <button type="button" aria-label="Close">
      {children}
    </button>
  );
  return {
    Modal: {
      Backdrop,
      Container: Passthrough,
      Dialog,
      Header: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
      CloseTrigger,
    },
  };
});

const images: ImageInfo[] = [
  { path: "/a.jpg", width: 1920, height: 1080, aspectRatio: 1.778 },
  { path: "/b.jpg", width: 1920, height: 1080, aspectRatio: 1.778 },
  { path: "/c.jpg", width: 1920, height: 1080, aspectRatio: 1.778 },
];

describe("stepIndex", () => {
  it("moves forward and backward inside the list", () => {
    expect(stepIndex(0, 1, 3)).toBe(1);
    expect(stepIndex(2, -1, 3)).toBe(1);
  });

  it("wraps past both ends", () => {
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(2);
  });

  it("returns 0 for an empty list instead of NaN", () => {
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});

describe("Lightbox", () => {
  it("renders nothing without images", () => {
    const { container } = render(<Lightbox images={[]} title="Dune" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one thumbnail button per image and no dialog until one is clicked", () => {
    render(<Lightbox images={images} title="Dune" />);
    expect(screen.getAllByRole("button", { name: /^Open image \d of 3$/ })).toHaveLength(3);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens at the clicked index, showing the counter and the full-size image", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 2 of 3" }));
    expect(screen.getByRole("dialog", { name: "Dune images" })).toBeInTheDocument();
    expect(screen.getByText("2 / 3", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Dune image 2" })).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/original/b.jpg",
    );
  });

  it("steps with ArrowRight and ArrowLeft, wrapping at both ends", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 3 of 3" }));
    expect(screen.getByText("3 / 3", { selector: "span" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("1 / 3", { selector: "span" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("3 / 3", { selector: "span" })).toBeInTheDocument();
  });

  it("ignores arrow keys while it is closed, so the page's own key handling is untouched", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "Open image 1 of 3" }));
    expect(screen.getByText("1 / 3", { selector: "span" })).toBeInTheDocument();
  });

  it("steps with the previous/next buttons too", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 1 of 3" }));
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    expect(screen.getByText("2 / 3", { selector: "span" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    expect(screen.getByText("1 / 3", { selector: "span" })).toBeInTheDocument();
  });

  it("leaves other keys alone while open", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 2 of 3" }));
    fireEvent.keyDown(window, { key: "a" });
    expect(screen.getByText("2 / 3", { selector: "span" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/common/Lightbox.test.tsx`
Expected: FAIL — cannot find module `@/features/common/Lightbox`.

- [ ] **Step 3: Implement `Lightbox.tsx`**

```tsx
"use client";
import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Modal } from "@heroui/react";
import { backdropUrl } from "@/lib/tmdb/images";
import type { ImageInfo } from "@/lib/types";

/** Wraps at both ends: stepping left from the first image lands on the last. */
export function stepIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (current + delta + length) % length;
}

const ARROW_BUTTON_CLASSES =
  "flex h-10 w-10 items-center justify-center rounded-full bg-[#27272a] text-lg text-white/80 transition-colors hover:bg-[#3f3f46] hover:text-white";

function Lightbox({ images, title }: { images: ImageInfo[]; title: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [index, setIndex] = useState(0);

  const step = useCallback(
    (delta: number) => setIndex((current) => stepIndex(current, delta, images.length)),
    [images.length],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, step]);

  // After the hooks, so the hook order stays stable for every render.
  if (images.length === 0) return null;

  const current = images[index];
  const fullSrc = backdropUrl(current.path, "original");

  return (
    <>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 scrollbar-none">
        {images.map((image, position) => {
          const thumbSrc = backdropUrl(image.path, "w500");
          if (!thumbSrc) return null;
          return (
            <li key={image.path} className="shrink-0">
              <button
                type="button"
                aria-label={`Open image ${position + 1} of ${images.length}`}
                onClick={() => {
                  setIndex(position);
                  setIsOpen(true);
                }}
                className="relative block h-24 w-44 cursor-pointer overflow-hidden rounded-[10px] bg-[#27272a] brightness-75 transition hover:brightness-100 md:h-28 md:w-52"
              >
                <Image
                  fill
                  sizes="208px"
                  alt={`${title} thumbnail ${position + 1}`}
                  className="object-cover"
                  src={thumbSrc}
                />
              </button>
            </li>
          );
        })}
      </ul>

      <Modal.Backdrop
        variant="blur"
        isDismissable
        isKeyboardDismissDisabled={false}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
      >
        <Modal.Container placement="center" size="cover">
          <Modal.Dialog
            aria-label={`${title} images`}
            className="relative z-50 mx-1 my-1 flex h-full max-h-[90dvh] w-full max-w-[92dvw] flex-col gap-0 overflow-hidden rounded-[14px] bg-surface p-0 shadow-nextui-sm sm:mx-6 sm:my-10"
          >
            <Modal.Header className="flex flex-initial flex-row items-center gap-3 px-6 py-4">
              {/* v2's ModalContent shipped a close button by default: 32x32 at
                  top-1/right-1, 16px icon, foreground-500 — matched here and in VideoItem. */}
              <Modal.CloseTrigger className="absolute end-1 top-1 size-8 rounded-full bg-transparent p-2 text-[#a1a1aa] transition-colors hover:bg-[#27272a] active:bg-[#3f3f46]">
                <svg
                  aria-hidden="true"
                  className="mx-0 my-0 size-4"
                  fill="none"
                  focusable="false"
                  height="1em"
                  role="presentation"
                  viewBox="0 0 24 24"
                  width="1em"
                >
                  <path
                    d="M18 6L6 18M6 6l12 12"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                  />
                </svg>
              </Modal.CloseTrigger>
              <span className="text-sm text-white/60">{`${index + 1} / ${images.length}`}</span>
            </Modal.Header>

            <Modal.Body className="flex h-full w-full flex-1 flex-col gap-3 px-6 py-2">
              <div className="relative h-full w-full">
                {fullSrc && (
                  <Image
                    fill
                    sizes="92vw"
                    alt={`${title} image ${index + 1}`}
                    className="object-contain"
                    src={fullSrc}
                  />
                )}
              </div>
            </Modal.Body>

            <Modal.Footer className="flex flex-initial items-center justify-center gap-4 px-6 py-4">
              <button
                type="button"
                aria-label="Previous image"
                onClick={() => step(-1)}
                className={ARROW_BUTTON_CLASSES}
              >
                &larr;
              </button>
              <button
                type="button"
                aria-label="Next image"
                onClick={() => step(1)}
                className={ARROW_BUTTON_CLASSES}
              >
                &rarr;
              </button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

export default Lightbox;
```
The counter is written as one template-literal child (`{`${index + 1} / ${images.length}`}`) rather than `{index + 1} / {images.length}`, so it is a single text node in one `<span>` — that is what lets the tests match it with `getByText("2 / 3", { selector: "span" })` and what behavior check 31 reads.

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- --run src/features/common/Lightbox.test.tsx`
Expected: PASS (12 assertions across 10 tests).

- [ ] **Step 5: Write the failing `ImageGallery` test**

`src/features/common/ImageGallery.test.tsx`:
```tsx
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ImageGallery from "@/features/common/ImageGallery";
import type { ImageInfo } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

// ImageGallery renders Lightbox, so the same HeroUI stand-in is needed here:
// React Aria's overlay portal needs window.matchMedia/ResizeObserver, which jsdom
// does not implement. See Lightbox.test.tsx and behavior check 31.
vi.mock("@heroui/react", () => {
  type P = { children?: ReactNode; isOpen?: boolean; "aria-label"?: string };
  const Backdrop = ({ isOpen, children }: P) => (isOpen ? <div>{children}</div> : null);
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  const Dialog = ({ children, ...rest }: P) => (
    <div role="dialog" aria-label={rest["aria-label"]}>
      {children}
    </div>
  );
  const CloseTrigger = ({ children }: P) => (
    <button type="button" aria-label="Close">
      {children}
    </button>
  );
  return {
    Modal: {
      Backdrop,
      Container: Passthrough,
      Dialog,
      Header: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
      CloseTrigger,
    },
  };
});

const images: ImageInfo[] = [{ path: "/a.jpg", width: 1920, height: 1080, aspectRatio: 1.778 }];

describe("ImageGallery", () => {
  it("renders nothing when the list is empty, so the optional section disappears", () => {
    const { container } = render(<ImageGallery images={[]} title="Dune" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders an Images heading and the thumbnail row", () => {
    render(<ImageGallery images={images} title="Dune" />);
    expect(screen.getByRole("heading", { name: "Images" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open image 1 of 1" })).toBeInTheDocument();
  });

  it("takes a different heading for the episode stills row", () => {
    render(<ImageGallery images={images} title="Winter Is Coming" heading="Stills" />);
    expect(screen.getByRole("heading", { name: "Stills" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 6: Run, expect failure, then implement `ImageGallery.tsx`**

Run: `npm test -- --run src/features/common/ImageGallery.test.tsx`
Expected: FAIL — cannot find module `@/features/common/ImageGallery`.

```tsx
import React from "react";
import Heading from "@/components/Heading";
import Lightbox from "@/features/common/Lightbox";
import type { ImageInfo } from "@/lib/types";

/**
 * Section shell for a row of images. Server-safe: it owns the heading and the
 * empty guard, and hands the interactive thumbnails + overlay to Lightbox, which
 * is the client half.
 */
function ImageGallery({
  images,
  title,
  heading = "Images",
}: {
  images: ImageInfo[];
  title: string;
  heading?: string;
}) {
  if (images.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{heading}</Heading>
      <Lightbox images={images} title={title} />
    </section>
  );
}

export default ImageGallery;
```

- [ ] **Step 7: Run, verify and commit**

Run: `npm test -- --run src/features/common/ImageGallery.test.tsx && npm run lint && npx tsc --noEmit && npm test -- --run`
Expected: PASS.

```bash
git add src/features/common/Lightbox.tsx src/features/common/Lightbox.test.tsx \
  src/features/common/ImageGallery.tsx src/features/common/ImageGallery.test.tsx
git commit -m "feat(detail): image gallery with a keyboard-driven lightbox"
```

---

### Task 7: Wire the new sections into the movie, series, person and episode pages

**Files:**
- Modify: `src/features/movies/MovieFacts.tsx`, `src/features/series/SeriesFacts.tsx`, `src/features/people/PersonHero.tsx` (slot props), `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`, `src/features/people/PersonView.tsx`, `src/features/series/EpisodeView.tsx` (insertions only)
- Test: `src/features/movies/MovieFacts.test.tsx`, `src/features/series/SeriesFacts.test.tsx`, `src/features/people/PersonHero.test.tsx` (append cases; every existing case keeps passing unchanged, because all three new props are optional)

**Interfaces:**
- Consumes: `KeywordChips`, `ExternalLinks`, `CertificationBadge`, `ImageGallery` (Tasks 5–6), `NetworkRow` (Task 5), `getMovieKeywords`/`getTvKeywords` (Task 2), `getMovieExternalIds`/`getTvExternalIds`/`getPersonExternalIds` (Task 3), `getMovieCertification`/`getTvContentRating`, `getMovieImages`/`getTvImages`/`getEpisodeImages` (Task 4).
- Produces:
  ```tsx
  <MovieFacts movie={MovieDetails} certification?={ReactNode} links?={ReactNode} />
  <SeriesFacts show={TvShowDetails} certification?={ReactNode} links?={ReactNode} />
  <PersonHero person={Person} links?={ReactNode} />
  ```

**Why slot props:** spec §3.4 puts `CertificationBadge`, `ExternalLinks` and `NetworkRow` *inside* `MovieFacts`/`SeriesFacts` (section slot 2), but those need TMDB fetches while the Facts components are synchronous and render data the page already has. Awaiting the fetches in the view would block the whole page and break the optional-section contract. So the Facts components take `ReactNode` slots and the views fill them with `<Suspense>`-wrapped async section components: the markup lands exactly where §3.4 says, the fetches still stream, and the Facts components stay pure and unit-testable. Recorded in Self-review.

**Section order (spec §3.4, binding).** After this task, the movie `Container` reads: `GenreChips` → `MovieFacts` (certification + external links inside) → `CastRow` → `Trailers` → **`ImageGallery`** → `WatchProviders` → `Reviews` → Similar grid → **`KeywordChips`** → `CollectionGrid`. Series reads: `GenreChips` → `SeriesFacts` (certification + networks + links inside) → `SeasonPicker` → `CastRow` → `Trailers` → **`ImageGallery`** → `WatchProviders` → `Reviews` → Similar grid → **`KeywordChips`**. B's `KeyCrew` (slot 3) and A's `RelatedTabs` (slot 10, replacing the Similar grid) land in this same ordering at merge time.

- [ ] **Step 1: Add the failing slot-prop tests**

Append to `src/features/movies/MovieFacts.test.tsx` (keep every existing case):
```tsx
  it("renders the certification slot inside the facts row and the links slot at the end", () => {
    render(
      <MovieFacts
        movie={movie({})}
        certification={<span data-slot="certification">PG-13</span>}
        links={<span data-slot="links">links</span>}
      />,
    );
    expect(screen.getByText("PG-13")).toBeInTheDocument();
    expect(screen.getByText("links")).toBeInTheDocument();
  });

  it("still renders when only the slots have content", () => {
    const { container } = render(
      <MovieFacts
        movie={movie({ runtime: null, releaseDate: "", tagline: null, collection: null })}
        certification={<span>PG-13</span>}
      />,
    );
    expect(container).not.toBeEmptyDOMElement();
    expect(screen.getByText("PG-13")).toBeInTheDocument();
  });
```

Append to `src/features/series/SeriesFacts.test.tsx`:
```tsx
  it("renders the certification and links slots", () => {
    render(
      <SeriesFacts
        show={show({})}
        certification={<span>TV-MA</span>}
        links={<span>links</span>}
      />,
    );
    expect(screen.getByText("TV-MA")).toBeInTheDocument();
    expect(screen.getByText("links")).toBeInTheDocument();
  });

  it("renders a network row when the show carries networks", () => {
    // `networks` is added to TvShowDetails by sub-project B; until it merges this
    // worktree's type has no such field, which is exactly the shape the temporary
    // structural read in SeriesFacts.tsx handles.
    render(<SeriesFacts show={{ ...show({}), networks: [{ id: 213, name: "Netflix", logoPath: null }] }} />);
    expect(screen.getByRole("link", { name: "Netflix" })).toHaveAttribute("href", "/networks/213");
  });

  it("renders no network row when the show has none", () => {
    render(<SeriesFacts show={show({})} />);
    expect(screen.queryByRole("link", { name: "Netflix" })).not.toBeInTheDocument();
  });
```
`show({})` is the existing factory already defined at the top of `SeriesFacts.test.tsx`; read that file before writing, and reuse it rather than declaring a second one. The spread object in the networks case is a deliberate structural extension of the fixture — it compiles today because object spread into a `TvShowDetails`-typed prop is checked structurally at the call site, and it keeps compiling after B merges because B declares the very same field.

Append to `src/features/people/PersonHero.test.tsx`:
```tsx
  it("renders the links slot under the facts list", () => {
    render(<PersonHero person={person} links={<span>external links</span>} />);
    expect(screen.getByText("external links")).toBeInTheDocument();
  });

  it("renders without a links slot exactly as before", () => {
    render(<PersonHero person={person} />);
    expect(screen.queryByText("external links")).not.toBeInTheDocument();
  });
```
Note the difference from the two files above: `PersonHero.test.tsx` declares `person` as a plain `const person: Person = { … }` object, **not** a `person(over)` factory. Use it as a bare identifier, exactly as the existing cases in that file do.

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/movies/MovieFacts.test.tsx src/features/series/SeriesFacts.test.tsx src/features/people/PersonHero.test.tsx`
Expected: FAIL — the new props are rejected by the current component types / the slot content never renders / no Netflix link.

- [ ] **Step 3: Add the slots to `MovieFacts.tsx`**

Replace the component (imports at the top of the file stay, plus no new import is needed) with:
```tsx
function MovieFacts({
  movie,
  certification,
  links,
}: {
  movie: MovieDetails;
  /** Filled by MovieDetailsView with a <Suspense>-wrapped <CertificationBadge>. */
  certification?: React.ReactNode;
  /** Filled by MovieDetailsView with a <Suspense>-wrapped <ExternalLinks>. */
  links?: React.ReactNode;
}) {
  const release = formatDate(movie.releaseDate);
  const runtime = formatRuntime(movie.runtime);

  if (!release && !runtime && !movie.tagline && !movie.collection && !certification && !links) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2">
      {(release || runtime || certification) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
          {release && <span>{release}</span>}
          {runtime && <span>{runtime}</span>}
          {certification}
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
      {links}
    </section>
  );
}
```
A `<Suspense>` element is truthy even before it resolves to nothing, so on a title with no US certification the facts row renders an empty flex `div`. That is a zero-height element with no visible effect (the row has no border, background or padding), and it is the price of streaming the badge instead of blocking the page.

- [ ] **Step 4: Add the slots and the network row to `SeriesFacts.tsx`**

Full new file contents:
```tsx
import React from "react";
import NetworkRow from "@/features/series/NetworkRow";
import { formatDate } from "@/lib/utils";
import type { Network, TvShowDetails } from "@/lib/types";

// --- C: temporary until B merges ---
// Sub-project B maps TMDB's `networks` onto TvShowDetails (spec §3.2). Until B
// merges, this worktree's TvShowDetails has no such field, so it is read
// structurally here instead of as `show.networks`. ON MERGE: DELETE this helper
// and pass `show.networks` directly — the value and the type are identical.
function showNetworks(show: TvShowDetails): Network[] {
  return (show as TvShowDetails & { networks?: Network[] }).networks ?? [];
}
// --- end C temporary ---

function SeriesFacts({
  show,
  certification,
  links,
}: {
  show: TvShowDetails;
  /** Filled by SeriesDetailsView with a <Suspense>-wrapped <CertificationBadge>. */
  certification?: React.ReactNode;
  /** Filled by SeriesDetailsView with a <Suspense>-wrapped <ExternalLinks>. */
  links?: React.ReactNode;
}) {
  const firstAired = formatDate(show.releaseDate);
  const seasonsLabel = show.numberOfSeasons === 1 ? "1 season" : `${show.numberOfSeasons} seasons`;
  const episodesLabel = show.numberOfEpisodes === 1 ? "1 episode" : `${show.numberOfEpisodes} episodes`;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
        <span>{seasonsLabel} &middot; {episodesLabel}</span>
        {firstAired && <span>First aired {firstAired}</span>}
        {certification}
      </div>
      {show.tagline && <p className="italic text-white/50">{show.tagline}</p>}
      <NetworkRow networks={showNetworks(show)} />
      {links}
    </section>
  );
}

export default SeriesFacts;
```

- [ ] **Step 5: Add the links slot to `PersonHero.tsx`**

Change the signature and insert one line — nothing else in the file changes:
```tsx
function PersonHero({ person, links }: { person: Person; links?: React.ReactNode }) {
```
and, inside the right-hand column, insert `{links}` between the closing `</dl>` and the existing `<Biography text={person.biography} />` line:
```tsx
        </dl>
        {links}
        <Biography text={person.biography} />
```

- [ ] **Step 6: Run the three component test files, expect pass**

Run: `npm test -- --run src/features/movies/MovieFacts.test.tsx src/features/series/SeriesFacts.test.tsx src/features/people/PersonHero.test.tsx`
Expected: PASS, including every pre-existing case.

- [ ] **Step 7: Wire `MovieDetailsView.tsx`**

Add five imports after the existing `import { getCollection } from "@/lib/tmdb/collections";` line:
```tsx
import CertificationBadge from "@/features/common/CertificationBadge";
import ExternalLinks from "@/features/common/ExternalLinks";
import ImageGallery from "@/features/common/ImageGallery";
import KeywordChips from "@/features/common/KeywordChips";
import { getMovieCertification } from "@/lib/tmdb/certifications";
import { getMovieExternalIds } from "@/lib/tmdb/externalIds";
import { getMovieImages } from "@/lib/tmdb/gallery";
import { getMovieKeywords } from "@/lib/tmdb/keywords";
```

Add four async section components immediately after the existing `MovieCollection` function and before `async function MovieDetailsView({ id }: { id: string }) {`:
```tsx
async function MovieCertification({ id }: { id: string }) {
  const certification = await getMovieCertification(id).catch((e: unknown) => {
    console.warn(`certification unavailable for movie ${id}`, e);
    return { rating: null, releaseDate: null };
  });
  return <CertificationBadge certification={certification} />;
}

async function MovieLinks({ id, name, homepage }: { id: string; name: string; homepage: string | null }) {
  const links = await getMovieExternalIds(id, homepage).catch((e: unknown) => {
    console.warn(`external links unavailable for movie ${id}`, e);
    return null;
  });
  if (!links) return null;
  return <ExternalLinks links={links} name={name} />;
}

async function MovieGallery({ id, title }: { id: string; title: string }) {
  const images = await getMovieImages(id).catch((e: unknown) => {
    console.warn(`images unavailable for movie ${id}`, e);
    return { backdrops: [], posters: [] };
  });
  return <ImageGallery images={images.backdrops} title={title} />;
}

async function MovieKeywords({ id }: { id: string }) {
  const keywords = await getMovieKeywords(id).catch((e: unknown) => {
    console.warn(`keywords unavailable for movie ${id}`, e);
    return [];
  });
  return <KeywordChips keywords={keywords} mediaType="movie" />;
}
```

Replace the existing single line `<MovieFacts movie={movie} />` (slot 2) with:
```tsx
        <MovieFacts
          movie={movie}
          certification={
            <Suspense fallback={null}>
              <MovieCertification id={id} />
            </Suspense>
          }
          links={
            <Suspense fallback={null}>
              <MovieLinks id={id} name={movie.title} homepage={movie.homepage} />
            </Suspense>
          }
        />
```

Insert the gallery (slot 7) between the Trailers block and the Providers block — that is, immediately after the existing
```tsx
        <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
          <MovieVideos id={id} />
        </Suspense>
```
and immediately before the existing `<Suspense fallback={null}><MovieProviders id={id} /></Suspense>`:
```tsx
        <Suspense fallback={null}>
          <MovieGallery id={id} title={movie.title} />
        </Suspense>
```

Insert the keyword chips (slot 11) immediately after the existing Similar block —
```tsx
        <Suspense fallback={<ListSkeleton />}>
          <MediaGrid fetchItems={() => getSimilarMovies(id)} title="Similar Movies" />
        </Suspense>
```
— and immediately before the existing `{movie.collection && (` line:
```tsx
        <Suspense fallback={null}>
          <MovieKeywords id={id} />
        </Suspense>
```
Sub-project A replaces that Similar `MediaGrid` block with `RelatedTabs`; the anchor for this insertion is "directly after whatever occupies slot 10", so at merge time the keyword block simply follows `RelatedTabs` instead.

- [ ] **Step 8: Wire `SeriesDetailsView.tsx`**

Add the imports after the existing `import { getTvShowReviews } from "@/lib/tmdb/reviews";` line:
```tsx
import CertificationBadge from "@/features/common/CertificationBadge";
import ExternalLinks from "@/features/common/ExternalLinks";
import ImageGallery from "@/features/common/ImageGallery";
import KeywordChips from "@/features/common/KeywordChips";
import { getTvContentRating } from "@/lib/tmdb/certifications";
import { getTvExternalIds } from "@/lib/tmdb/externalIds";
import { getTvImages } from "@/lib/tmdb/gallery";
import { getTvKeywords } from "@/lib/tmdb/keywords";
```

Add four async section components after the existing `SeriesReviews` function and before `async function SeriesDetailsView({ id }: { id: string }) {`:
```tsx
async function SeriesCertification({ id }: { id: string }) {
  const certification = await getTvContentRating(id).catch((e: unknown) => {
    console.warn(`content rating unavailable for tv ${id}`, e);
    return { rating: null, releaseDate: null };
  });
  return <CertificationBadge certification={certification} />;
}

async function SeriesLinks({ id, name, homepage }: { id: string; name: string; homepage: string | null }) {
  const links = await getTvExternalIds(id, homepage).catch((e: unknown) => {
    console.warn(`external links unavailable for tv ${id}`, e);
    return null;
  });
  if (!links) return null;
  return <ExternalLinks links={links} name={name} />;
}

async function SeriesGallery({ id, title }: { id: string; title: string }) {
  const images = await getTvImages(id).catch((e: unknown) => {
    console.warn(`images unavailable for tv ${id}`, e);
    return { backdrops: [], posters: [] };
  });
  return <ImageGallery images={images.backdrops} title={title} />;
}

async function SeriesKeywords({ id }: { id: string }) {
  const keywords = await getTvKeywords(id).catch((e: unknown) => {
    console.warn(`keywords unavailable for tv ${id}`, e);
    return [];
  });
  return <KeywordChips keywords={keywords} mediaType="tv" />;
}
```

Replace the existing single line `<SeriesFacts show={show} />` with:
```tsx
        <SeriesFacts
          show={show}
          certification={
            <Suspense fallback={null}>
              <SeriesCertification id={id} />
            </Suspense>
          }
          links={
            <Suspense fallback={null}>
              <SeriesLinks id={id} name={show.title} homepage={show.homepage} />
            </Suspense>
          }
        />
```

Insert the gallery immediately after the existing Trailers block (`<SeriesVideos id={id} />`) and before the Providers block:
```tsx
        <Suspense fallback={null}>
          <SeriesGallery id={id} title={show.title} />
        </Suspense>
```

Insert the keyword chips immediately after the existing Similar block (`<MediaGrid fetchItems={() => getSimilarTvShows(id)} title="Similar Tv Shows" />`), as the last child of `Container` (series pages have no collection grid):
```tsx
        <Suspense fallback={null}>
          <SeriesKeywords id={id} />
        </Suspense>
```

- [ ] **Step 9: Wire `PersonView.tsx`**

Add two imports after the existing `import { getPerson, getPersonFilmography } from "@/lib/tmdb/people";` line:
```tsx
import ExternalLinks from "@/features/common/ExternalLinks";
import { getPersonExternalIds } from "@/lib/tmdb/externalIds";
```

Add one async section component after the existing `PersonFilmography` function:
```tsx
async function PersonLinks({ id, name }: { id: string; name: string }) {
  const links = await getPersonExternalIds(id).catch((e: unknown) => {
    console.warn(`external links unavailable for person ${id}`, e);
    return null;
  });
  if (!links) return null;
  return <ExternalLinks links={links} name={name} />;
}
```

Replace the existing single line `<PersonHero person={person} />` with:
```tsx
      <PersonHero
        person={person}
        links={
          <Suspense fallback={null}>
            <PersonLinks id={id} name={person.name} />
          </Suspense>
        }
      />
```
`Suspense` is already imported in this file.

- [ ] **Step 10: Wire `EpisodeView.tsx`**

Change the React import line to add `Suspense`:
```tsx
import React, { Suspense } from "react";
```
Add two imports next to the existing ones:
```tsx
import ImageGallery from "@/features/common/ImageGallery";
import { getEpisodeImages } from "@/lib/tmdb/gallery";
```
Add one async section component immediately before `async function EpisodeView({` (after `findEpisodeNeighbours`):
```tsx
async function EpisodeStills({
  seriesId,
  seasonNumber,
  episodeNumber,
  title,
}: {
  seriesId: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
}) {
  const stills = await getEpisodeImages(seriesId, seasonNumber, episodeNumber).catch((e: unknown) => {
    console.warn(`stills unavailable for ${seriesId} s${seasonNumber}e${episodeNumber}`, e);
    return [];
  });
  return <ImageGallery images={stills} title={title} heading="Stills" />;
}
```
Insert the stills row immediately after the existing `<CastRow cast={episode.guestStars} title="Guest Stars" />` line and before the existing `<nav aria-label="Episode navigation"` block:
```tsx
      <Suspense fallback={null}>
        <EpisodeStills
          seriesId={seriesId}
          seasonNumber={season}
          episodeNumber={number}
          title={episode.name}
        />
      </Suspense>
```
`season` and `number` are the already-validated numbers in scope from the top of `EpisodeView`.

- [ ] **Step 11: Build, smoke-test and commit**

Run: `npm run lint && npx tsc --noEmit && npm test -- --run && npm run build`

```bash
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
for p in "/movies/969681" "/movies/634649" "/series/51025" "/people/287" "/series/1399/season/1/episode/1"; do
  printf "%-40s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3100$p")"
done
curl -s "http://localhost:3100/movies/969681" | grep -o 'href="/keywords/[0-9]*"' | head -3
curl -s "http://localhost:3100/movies/969681" | grep -o 'aria-label="Open image 1 of [0-9]*"' | head -1
curl -s "http://localhost:3100/movies/969681" | grep -o 'https://www.imdb.com/title/[a-z0-9]*' | head -1
curl -s "http://localhost:3100/people/287"    | grep -o 'https://www.imdb.com/name/[a-z0-9]*' | head -1
curl -s "http://localhost:3100/series/1399/season/1/episode/1" | grep -o ">Stills<" | head -1
kill $(lsof -ti:3100)
```
Expected: every page 200; at least one `/keywords/<id>` href and one `Open image 1 of N` thumbnail on the movie page; an IMDb **title** URL on the movie page and an IMDb **name** URL on the person page; `>Stills<` on the episode page. `/series/51025` is expected to show **no** keyword row (TMDB returns none for it) and **no** network row (B's `networks` mapping is not in this worktree).

```bash
git add src/features/movies/MovieFacts.tsx src/features/movies/MovieFacts.test.tsx \
  src/features/series/SeriesFacts.tsx src/features/series/SeriesFacts.test.tsx \
  src/features/people/PersonHero.tsx src/features/people/PersonHero.test.tsx \
  src/features/movies/MovieDetailsView.tsx src/features/series/SeriesDetailsView.tsx \
  src/features/people/PersonView.tsx src/features/series/EpisodeView.tsx
git commit -m "feat(detail): certification, external links, galleries, networks and keywords on every detail page"
```

---

### Task 8: `/keywords/[id]` and `/networks/[id]`

**Files:**
- Modify: `src/lib/tmdb/discover.ts`, `src/lib/tmdb/discover.test.ts` (temporary C block — A owns the real implementation)
- Create: `src/features/media/KeywordView.tsx`, `src/features/series/NetworkView.tsx`, `src/app/keywords/[id]/page.tsx`, `loading.tsx`, `error.tsx`, `src/app/networks/[id]/page.tsx`, `loading.tsx`, `error.tsx`

**Interfaces:**
- Consumes: `getKeyword` (Task 2), `getNetwork` (Task 4), `paths` (Task 1), `discoverMovies`/`discoverTvShows` (`@/lib/tmdb/discover`), `MediaGrid`, `Container`, `ListSkeleton`, `TmdbError`, `logoUrl`.
- Produces:
  ```tsx
  <KeywordView keywordId={number} mediaType={MediaType} page={number} />  // async server component
  <NetworkView networkId={number} page={number} />                        // async server component
  // and, temporarily, in @/lib/tmdb/discover:
  discoverMovies({ genreId?, keywordId?, page? })
  discoverTvShows({ genreId?, keywordId?, networkId?, page? })
  ```

Both views follow `GenreGridView` exactly: the header object is **required** (TMDB 404 → `notFound()`, anything else propagates to `error.tsx`), and the page of results is fetched inside `MediaGrid`'s own `<Suspense>` with `displayCount={21} showPagination`.

- [ ] **Step 1: Add the temporary discover test block**

Append to `src/lib/tmdb/discover.test.ts`, after the existing `describe("discoverTvShows", ...)` block:
```ts
// --- C: temporary until A merges ---
// Sub-project A owns the real filtered discover (spec §3.2: sort/year/minRating/
// language/status). C only needs the keywordId/networkId params its keyword and
// network views pass. ON MERGE: take A's version of discover.ts and
// discover.test.ts wholesale and DELETE this block; A's own tests cover these
// params, and KeywordView/NetworkView already call A's documented signature.
describe("C: keyword and network discover params", () => {
  it("sends with_keywords for discoverMovies", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    await discoverMovies({ keywordId: 9715, page: 2 });
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/discover/movie") && u.includes("with_keywords=9715"))).toBe(true);
    expect(calls.some((u) => u.includes("page=2"))).toBe(true);
    expect(calls.some((u) => u.includes("with_genres="))).toBe(false);
  });

  it("sends with_keywords for discoverTvShows", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    await discoverTvShows({ keywordId: 9715 });
    expect(
      fetchMock.mock.calls.some((c) => String(c[0]).includes("with_keywords=9715")),
    ).toBe(true);
  });

  it("sends with_networks for discoverTvShows", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    const page = await discoverTvShows({ networkId: 213 });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("with_networks=213"))).toBe(true);
    expect(page.items[0].mediaType).toBe("tv");
  });
});
// --- end C temporary ---
```
`stubSequence`, `genresMovie`, `genresTv`, `rawMovies` and `rawTv` are the helpers and fixtures already declared at the top of `discover.test.ts` — read that file first and reuse them rather than redeclaring.

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/discover.test.ts`
Expected: FAIL — `keywordId`/`networkId` are not accepted by the current parameter types (a TypeScript error surfaced by Vitest, plus the `with_keywords`/`with_networks` assertions failing).

- [ ] **Step 3: Widen `discover.ts` inside a delimited temporary block**

Replace both function definitions in `src/lib/tmdb/discover.ts` (the imports and `DISCOVER_PARAMS` above them are unchanged) with:
```ts
// --- C: temporary until A merges ---
// Sub-project A owns the real filtered discover (spec §3.2: sort, year, minRating,
// language, status). C widens the two existing functions to exactly the subset of
// A's documented signature that its keyword and network views need —
// `keywordId` and `networkId` — and nothing else. `genreId` becomes optional for
// the same reason; GenreGridView still always passes it.
// ON MERGE: take A's version of this whole file and DELETE this block.
// KeywordView and NetworkView call `discoverMovies({ keywordId, page })` and
// `discoverTvShows({ keywordId | networkId, page })`, which A's signature accepts
// unchanged, so no call site needs editing.
export async function discoverMovies({
  genreId,
  keywordId,
  page = 1,
}: {
  genreId?: number;
  keywordId?: number;
  page?: number;
}): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>("/discover/movie", {
      ...DISCOVER_PARAMS,
      with_genres: genreId,
      with_keywords: keywordId,
      page,
    }),
  ]);
  return toMoviePage(raw, genres);
}

export async function discoverTvShows({
  genreId,
  keywordId,
  networkId,
  page = 1,
}: {
  genreId?: number;
  keywordId?: number;
  networkId?: number;
  page?: number;
}): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>("/discover/tv", {
      ...DISCOVER_PARAMS,
      with_genres: genreId,
      with_keywords: keywordId,
      with_networks: networkId,
      page,
    }),
  ]);
  return toTvPage(raw, genres);
}
// --- end C temporary ---
```
`tmdbFetch`'s `buildUrl` skips `undefined` params, so an unused filter simply never appears in the URL — which is what the "no `with_genres=`" assertion checks.

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- --run src/lib/tmdb/discover.test.ts && npx tsc --noEmit`
Expected: PASS, including the pre-existing genre tests.

- [ ] **Step 5: Implement `KeywordView.tsx`**

`src/features/media/KeywordView.tsx`:
```tsx
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { TmdbError } from "@/lib/tmdb/client";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import { getKeyword } from "@/lib/tmdb/keywords";
import type { MediaType } from "@/lib/types";

async function KeywordView({
  keywordId,
  mediaType,
  page,
}: {
  keywordId: number;
  mediaType: MediaType;
  page: number;
}) {
  const keyword = await getKeyword(keywordId).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const heading = `${keyword.name} ${mediaType === "movie" ? "Movies" : "Series"}`;

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      {/* TMDB keyword names are lowercase ("superhero"); `capitalize` titles them
          without mutating the data. Heading only implements as="h2", so this is a raw h1. */}
      <h1 className="text-3xl font-bold text-white capitalize drop-shadow-xl md:text-5xl">
        {heading}
      </h1>
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={heading}
          hideTitle
          fetchItems={() =>
            mediaType === "movie"
              ? discoverMovies({ keywordId, page })
              : discoverTvShows({ keywordId, page })
          }
          displayCount={21}
          showPagination
        />
      </Suspense>
    </Container>
  );
}

export default KeywordView;
```

- [ ] **Step 6: Implement `NetworkView.tsx`**

`src/features/series/NetworkView.tsx`:
```tsx
import React, { Suspense } from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { TmdbError } from "@/lib/tmdb/client";
import { discoverTvShows } from "@/lib/tmdb/discover";
import { logoUrl } from "@/lib/tmdb/images";

async function NetworkView({ networkId, page }: { networkId: number; page: number }) {
  const network = await getNetwork(networkId).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const heading = `${network.name} Series`;
  const src = logoUrl(network.logoPath, "w185");

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <div className="flex items-center gap-4">
        {src && (
          <Image
            width={120}
            height={40}
            alt={network.name}
            className="h-8 w-auto object-contain md:h-10"
            src={src}
          />
        )}
        <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">{heading}</h1>
      </div>
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={heading}
          hideTitle
          fetchItems={() => discoverTvShows({ networkId, page })}
          displayCount={21}
          showPagination
        />
      </Suspense>
    </Container>
  );
}

export default NetworkView;
```
Add the `getNetwork` import alongside the others at the top of the file:
```tsx
import { getNetwork } from "@/lib/tmdb/networks";
```

- [ ] **Step 7: Create the four route files for `/keywords/[id]`**

`src/app/keywords/[id]/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import KeywordView from "@/features/media/KeywordView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. D replaces this with `@/lib/params`. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function KeywordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string; page?: string }>;
}) {
  const { id } = await params;
  const { type, page } = await searchParams;

  // Validate the raw string first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and resolve the wrong keyword.
  if (!/^\d+$/.test(id)) notFound();

  // Per spec §3.3 the type defaults to "movie"; an unknown value falls back to it
  // rather than 404ing, matching the trending page's rule for unknown params.
  return (
    <KeywordView
      keywordId={Number(id)}
      mediaType={type === "tv" ? "tv" : "movie"}
      page={parsePage(page)}
    />
  );
}
```

`src/app/keywords/[id]/loading.tsx`:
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

`src/app/keywords/[id]/error.tsx`:
```tsx
"use client";
import { useEffect } from "react";
import Container from "@/components/Container";

export default function KeywordError({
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
      <p className="text-xl text-white">Could not load this keyword right now.</p>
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

- [ ] **Step 8: Create the three route files for `/networks/[id]`**

`src/app/networks/[id]/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import NetworkView from "@/features/series/NetworkView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. D replaces this with `@/lib/params`. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function NetworkPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page } = await searchParams;

  // Validate the raw string first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and resolve the wrong network.
  if (!/^\d+$/.test(id)) notFound();

  return <NetworkView networkId={Number(id)} page={parsePage(page)} />;
}
```

`src/app/networks/[id]/loading.tsx`: identical content to `src/app/keywords/[id]/loading.tsx` above.

`src/app/networks/[id]/error.tsx`: identical to `src/app/keywords/[id]/error.tsx` above, except the component name is `NetworkError` and the message reads `Could not load this network right now.`

- [ ] **Step 9: Build, smoke-test and commit**

Run: `npm run lint && npx tsc --noEmit && npm test -- --run && npm run build`
Expected: the route table gains `/keywords/[id]` and `/networks/[id]`.

```bash
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
for p in "/keywords/9715" "/keywords/9715?page=2" "/keywords/9715?type=tv" "/keywords/9715?type=bogus" \
         "/networks/213" "/networks/213?page=2" "/keywords/999999999" "/networks/999999999" "/keywords/abc" "/networks/abc"; do
  printf "%-34s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3100$p")"
done
curl -s "http://localhost:3100/keywords/9715"        | grep -o "superhero Movies" | head -1
curl -s "http://localhost:3100/keywords/9715?type=tv" | grep -o "superhero Series" | head -1
curl -s "http://localhost:3100/networks/213"          | grep -o "Netflix Series" | head -1
# Client bundles must never contain the API key.
grep -rl "$TMDB_API_KEY" .next/static && echo "KEY LEAKED INTO CLIENT BUNDLE" || echo "client bundle clean"
kill $(lsof -ti:3100)
```
Expected: the six valid URLs 200 (`?type=bogus` included — it falls back to movies); the two unknown ids 404; the two non-numeric ids 404; the three `grep`s print their headings; `client bundle clean`.

> Note on the 404s: sub-project D removes `src/app/loading.tsx`, which currently streams a 200 before a page can throw. Until D merges, these URLs may report **200 with a not-found body** rather than a 404 status. That is D's known bug, not this plan's — record the observed codes in the commit message and move on; D's behavior check 33 asserts the status once its fix is in.

```bash
git add src/lib/tmdb/discover.ts src/lib/tmdb/discover.test.ts \
  src/features/media/KeywordView.tsx src/features/series/NetworkView.tsx \
  "src/app/keywords/[id]/page.tsx" "src/app/keywords/[id]/loading.tsx" "src/app/keywords/[id]/error.tsx" \
  "src/app/networks/[id]/page.tsx" "src/app/networks/[id]/loading.tsx" "src/app/networks/[id]/error.tsx"
git commit -m "feat(detail): /keywords/[id] and /networks/[id] browse pages"
```

---

### Task 9: Visual harness — two new pages, behavior checks 29–32, re-baselines

**Files:**
- Modify: `scripts/visual/shoot.mjs`, `scripts/visual/behavior.mjs`, `scripts/visual/README.md`, `scripts/visual/baseline/*`

- [ ] **Step 1: Add the two pages to `shoot.mjs`**

Find the last literal push before the shoot loop, currently:
```js
    pagesToShoot.push({ slug: 'movies-634649', path: '/movies/634649' });
```
and add immediately after it, still before `for (const def of pagesToShoot) {`:
```js
    pagesToShoot.push({ slug: 'keywords-9715', path: '/keywords/9715' });
    pagesToShoot.push({ slug: 'networks-213', path: '/networks/213' });
```
Page count goes 16 → 18, PNG count 48 → 54. (A, B and D append their own pushes at the same spot; the insertion point — "immediately before `for (const def of pagesToShoot) {`" — is stable regardless of merge order.)

- [ ] **Step 2: Add behavior checks 29–32 to `behavior.mjs`**

`behavior.mjs` is a flat sequence of top-level `await test(name, viewport, fn)` calls; `D` is 1440×900, `M` is 390×844, and `base` is in scope. The last check physically present in this worktree is **20**; the shared brief reserves 21–24 for A and 25–28 for B, so C's checks are labelled **29–32** and appended directly after check 20 (or after whatever A/B already appended, if they merged first). Append immediately before the closing `await browser.close();` line:

```js
await test('29. keyword chip on a movie page navigates client-side to its keyword page', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const chip = page.locator('a[href^="/keywords/"]').first();
  if (!(await chip.count())) throw new Error('no keyword chips rendered on /movies/969681');
  const href = await chip.getAttribute('href');
  const label = (await chip.textContent())?.trim();
  await page.evaluate(() => { window.__marker = 'alive'; });
  await chip.click();
  await page.waitForURL(`**${href}`);
  const marker = await page.evaluate(() => window.__marker);
  const h1 = (await page.locator('h1').first().textContent())?.trim();
  if (marker !== 'alive') throw new Error('full document reload, not client-side navigation');
  if (!label || !h1 || !h1.toLowerCase().includes(label.toLowerCase())) {
    throw new Error(`h1="${h1}" does not contain chip text "${label}"`);
  }
  return `-> ${href} h1="${h1}" client-side`;
});

await test('30. keyword page pagination advances to page=2 with a different first card', D, async (page) => {
  await page.goto(base + '/keywords/9715', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const firstBefore = (await page.locator('h4.truncate').first().textContent())?.trim();
  if (!firstBefore) throw new Error('no cards rendered on /keywords/9715');
  const next = page.getByRole('button', { name: /next page button/i });
  if (!(await next.count())) throw new Error('no next control');
  await next.first().click();
  await page.waitForURL(/\/keywords\/9715.*[?&]page=2/, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const firstAfter = (await page.locator('h4.truncate').first().textContent())?.trim();
  if (!firstAfter || firstAfter === firstBefore) {
    throw new Error(`first card unchanged after paging: "${firstBefore}"`);
  }
  return `page=1 "${firstBefore}" -> page=2 "${firstAfter}"`;
});

await test('31. gallery thumbnail opens the lightbox; ArrowRight steps; Escape closes', D, async (page) => {
  await page.goto(base + '/movies/969681', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const thumb = page.getByRole('button', { name: /^Open image 1 of \d+$/ });
  if (!(await thumb.count())) throw new Error('no gallery thumbnails rendered on /movies/969681');
  await thumb.first().click();
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  const counter = page.locator('[role="dialog"] span').filter({ hasText: /^\d+ \/ \d+$/ }).first();
  const before = (await counter.textContent())?.trim();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  const after = (await counter.textContent())?.trim();
  if (!before || !after || before === after) {
    throw new Error(`ArrowRight did not advance the counter: "${before}" -> "${after}"`);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  if ((await page.locator('[role="dialog"]').count()) && (await dialog.isVisible())) {
    throw new Error('lightbox did not close on Escape');
  }
  return `lightbox ${before} -> ${after}, closed on Escape`;
});

await test('32. network page renders its header and a populated series grid', D, async (page) => {
  await page.goto(base + '/networks/213', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const h1 = (await page.locator('h1').first().textContent())?.trim();
  if (!h1 || !/netflix/i.test(h1)) throw new Error(`unexpected h1: "${h1}"`);
  const cards = await page.locator('h4.truncate').count();
  if (cards < 1) throw new Error('no series cards rendered on /networks/213');
  const logo = await page.locator('h1').first().locator('xpath=preceding-sibling::img').count();
  return `h1="${h1}" cards=${cards} logo=${logo}`;
});
```
`h4.truncate` is `MediaCard`'s title, already relied on by checks 9/10/18/30's siblings and by `shoot.mjs`'s click-through fallback; the `next page button` accessible name and the `[?&]page=2` pattern match the existing pagination checks exactly.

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
(`npm run visual:behavior -- <base>` chains two scripts in one npm command, so the `--` arg only reaches `spa-nav.mjs`; against a non-default port run both scripts directly, as above. README already documents this.)

Expected: `keywords-9715-*` and `networks-213-*` reported as missing from the baseline; `movies-969681-*`, `movies-634649-*`, `series-51025-*`, `people-287-*` and `series-1399-season-1-episode-1-*` FAIL at all three viewports; behavior 24/24 (or 32/32 if A's and B's checks are already merged in); spa-nav 5/5.

- [ ] **Step 4: Inspect every diff before re-baselining**

Open each `scripts/visual/out/report/<slug>-1440.diff.png` with the Read tool and confirm the change is exactly the section this sub-project added — nothing else may move except by being pushed down:

| Slug | Expected, intentional change |
|---|---|
| `movies-969681` | a `PG-13` certification chip in the facts row, an external-links icon row under the facts (IMDb, Facebook, Instagram, X), an **Images** thumbnail row between Trailers and Watch Providers, and a **Keywords** chip row after the Similar grid |
| `movies-634649` | the same facts-row certification chip, external-links row, Images row and Keywords row |
| `series-51025` | the certification chip (`NR`) and an external-links row containing **only IMDb** (TMDB has no socials for it), plus an Images row (5 backdrops). **No** keyword row (TMDB returns no keywords for 51025) and **no** network row (B's `networks` mapping is not in this worktree) |
| `people-287` | an external-links row (IMDb only) between the facts list and the biography |
| `series-1399-season-1-episode-1` | a **Stills** thumbnail row between Guest Stars and the previous/next navigation |

Also open `scripts/visual/out/candidate/keywords-9715-1440.png` and `networks-213-1440.png` and confirm they show the "superhero Movies" / "Netflix Series" heading over a populated grid. If any page's diff shows a change to layout, spacing, colors, typography, the nav bar or card chrome beyond the rows listed above, **stop and fix the code** — do not re-baseline. If `home`, a `?list=` page or a genre page fails, read its diff PNG and apply the README's live-data-drift rule before deciding.

- [ ] **Step 5: Re-baseline**

```bash
cp scripts/visual/out/candidate/movies-969681-*.png \
   scripts/visual/out/candidate/movies-634649-*.png \
   scripts/visual/out/candidate/series-51025-*.png \
   scripts/visual/out/candidate/people-287-*.png \
   scripts/visual/out/candidate/series-1399-season-1-episode-1-*.png \
   scripts/visual/out/candidate/keywords-9715-*.png \
   scripts/visual/out/candidate/networks-213-*.png \
   scripts/visual/baseline/
node -e '
const fs=require("fs");
const b=JSON.parse(fs.readFileSync("scripts/visual/baseline/manifest.json"));
const c=JSON.parse(fs.readFileSync("scripts/visual/out/candidate/manifest.json"));
const take=new Set(["movies-969681","movies-634649","series-51025","people-287",
  "series-1399-season-1-episode-1","keywords-9715","networks-213"]);
b.pages=b.pages.filter(p=>!take.has(p.slug)).concat(c.pages.filter(p=>take.has(p.slug)));
fs.writeFileSync("scripts/visual/baseline/manifest.json",JSON.stringify(b,null,2));'
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
```
Expected: 54/54 PASS, "Manifest differences: None".

- [ ] **Step 6: README and commit**

In `scripts/visual/README.md`:
- change the page count from 16 to **18** in the intro line;
- change the behavior count from 20 to **24** wherever it is stated (and note in the same sentence that A's 21–24 and B's 25–28 land alongside C's 29–32 once those merge, so the running total on the integration branch will be higher);
- add a paragraph after the genre-pages paragraph:
  ```
  The keyword page (`/keywords/9715`, slug `keywords-9715`) and the network page
  (`/networks/213`, slug `networks-213`) are shot against the shared brief's fixed
  ids — keyword 9715 is "superhero", network 213 is Netflix — so the baseline
  filenames stay stable. Both are grid pages driven by `/discover`, so their card
  content drifts the same way a `?list=` page's does; see "Live data drift".
  ```
- add `/keywords/9715` and `/networks/213` to the live-data-drift bullet list alongside the genre pages;
- append the four new behavior checks to the `behavior.mjs` description list ("a keyword chip navigating client-side to its keyword page, keyword-page pagination, the image lightbox opening/stepping/closing, and the network page's header and grid");
- add a dated re-baseline entry:
  ```
  2026-09-12 — Detail depth: movies-969681, movies-634649, series-51025, people-287 and
  series-1399-season-1-episode-1 re-baselined for the sections this sub-project adds — a US
  certification chip and an external-links row inside the facts block, an Images row between
  Trailers and Watch Providers, a Keywords chip row after the Similar grid, and a Stills row on the
  episode page. series-51025 gains no keyword row (TMDB returns no keywords for it) and no network
  row (sub-project B owns the `networks` mapping and had not merged yet). keywords-9715 and
  networks-213 added as new baselines.
  ```

```bash
git add scripts/visual/shoot.mjs scripts/visual/behavior.mjs scripts/visual/README.md scripts/visual/baseline
git commit -m "test(visual): cover keyword and network pages, lightbox and chips; re-baseline detail pages"
```

---

### Task 10: Docs

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Edit `CLAUDE.md`, additive lines only, in the existing sections**

- **Layout → routes list** (the `src/app/` bullet): add `/keywords/[id]?type=&page=` and `/networks/[id]?page=` to the route enumeration.
- **Layout → `src/lib/tmdb/` bullet:** add `keywords.ts`, `externalIds.ts`, `gallery.ts`, `networks.ts`, `certifications.ts` to the parenthesised file list.
- **Data flow**, append these sentences:
  > Detail pages carry five more optional sections, each with its own `Suspense` and its own catch/`console.warn`/empty render: keywords (`getMovieKeywords`/`getTvKeywords`, chips linking to `/keywords/[id]`), external links (`externalIds.ts` maps TMDB's bare handles to full URLs in the mapper, so components never build a service URL; an `nm`-prefixed IMDb id links to `/name/`, anything else to `/title/`), images (`gallery.ts`, `GALLERY_LIMIT = 12` per list, sorted by `vote_count` desc; episodes return a flat `stills` list), and the US certification (`certifications.ts`, `CERTIFICATION_REGION = "US"`, movies prefer release type 3 = theatrical). `lib/tmdb/images.ts` stays client-safe — all server-side image fetching lives in `gallery.ts`.
  > `MovieFacts`/`SeriesFacts`/`PersonHero` stay synchronous and take optional `ReactNode` slots (`certification`, `links`) that the detail views fill with `Suspense`-wrapped async components, so the badge and link rows stream without blocking the page while still rendering inside the facts block.
  > `/keywords/[id]` and `/networks/[id]` follow `GenreGridView`: the keyword (`getKeyword`) and network (`getNetwork`) headers are required data — a TMDB 404 maps to `notFound()` — while the grid comes from `discoverMovies({ keywordId })` / `discoverTvShows({ keywordId | networkId })` inside `MediaGrid`'s own `Suspense`. `/keywords/[id]` defaults to `type=movie`; an unknown `type` falls back to it rather than 404ing.
- **Stack → UI library:** append one sentence: "The image lightbox (`features/common/Lightbox.tsx`) uses HeroUI v3's controlled `Modal.Backdrop isOpen/onOpenChange` form with no `<Modal>` wrapper, the same shape `VideoItem.tsx` uses; its RTL test stubs `@heroui/react` because React Aria's overlay needs `matchMedia`/`ResizeObserver`, which jsdom lacks — the real overlay is covered by the behavior harness."

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: keyword/network routes, detail-depth modules and the facts slot pattern"
```

---

## Merge notes

C merges **last** (D → A → B → C). Files this plan touches that another sub-project also touches, or that carry a deliberately temporary block:

**Delete-on-merge blocks (the two that matter most — do not merge them in):**

1. `src/lib/tmdb/discover.ts` + `discover.test.ts` — the `// --- C: temporary until A merges ---` blocks (Task 8). **Take A's version of both files wholesale and drop C's blocks.** A's `discoverMovies({ genreId?, keywordId?, page, sort, year, minRating, language })` and `discoverTvShows({ …, networkId?, status })` already accept everything C's views pass, so `KeywordView.tsx` and `NetworkView.tsx` need no edit. Verify after merging: `npm test -- --run src/lib/tmdb/discover.test.ts` and a `grep -n "C: temporary" src/lib/tmdb/discover*.ts` that returns nothing.
2. `src/lib/types/detail.ts` — the `// --- C: temporary until B merges ---` `Network` interface (Task 1), and `src/features/series/SeriesFacts.tsx` — the `showNetworks()` helper in the matching block (Task 7). **Delete both.** B's `src/lib/types/crew.ts` exports `Network` through the same `@/lib/types` barrel, so leaving C's copy in place makes the barrel export the name twice (a TypeScript error, not a silent conflict — it will be obvious). Replace `showNetworks(show)` with `show.networks` in `SeriesFacts.tsx` once B's `TvShowDetails.networks` is present, and drop the now-unused `TvShowDetails` cast; `SeriesFacts.tsx`'s `import type { Network, TvShowDetails } from "@/lib/types";` also loses its now-unused explicit `Network` import at the same time (TypeScript infers the type structurally from `show.networks` once `TvShowDetails.networks: Network[]` exists), since an unused import fails lint. `NetworkRow.tsx`, `NetworkView.tsx` and `networks.ts` import `Network` from the barrel and need no edit either way. Verify: `grep -rn "C: temporary" src/` returns nothing after both deletions.

**Shared files with additive C edits:**

- `src/lib/tmdb/types.raw.ts` — one appended `// --- C: detail depth ---` block at the end of the file. A, B and D append their own blocks at the same place; resolve by keeping all blocks in whatever order they land.
- `src/lib/types/index.ts` — one appended `export * from "./detail";` line. A adds `discover`/`trending`, B adds `crew`, D adds `recent`; keep all lines.
- `src/app/paths.ts` — `keyword` and `network` added at the **end** of the `paths` object. A changes `movieGenre`/`seriesGenre`'s signatures and adds `trending`; B adds `people`. Different lines; keep all. `paths.test.ts` gains one independent `it` block per sub-project.
- `src/features/movies/MovieDetailsView.tsx` — C inserts four local async section components plus an `ImageGallery` Suspense block (slot 7, between the Trailers block and the Providers block) and a `KeywordChips` Suspense block (slot 11, directly after whatever occupies slot 10), and replaces the one-line `<MovieFacts movie={movie} />` with the slot-carrying form. B inserts `KeyCrew` directly after that `MovieFacts` element (slot 3); A replaces the Similar `MediaGrid` Suspense block with `RelatedTabs` (slot 10) — C's keyword block then follows `RelatedTabs`; D inserts `RecordRecentlyViewed` as the first child of the outer div and `ShareButton` after `DetailFavoriteButton`. Final order must match spec §3.4.
- `src/features/series/SeriesDetailsView.tsx` — the same, with `SeriesFacts`, and `KeywordChips` last inside `Container` (no collection grid on series).
- `src/features/movies/MovieFacts.tsx`, `src/features/series/SeriesFacts.tsx`, `src/features/people/PersonHero.tsx` — C is the only sub-project editing these (per the shared brief). The only changes to existing lines are the widened props, the widened empty-guard condition in `MovieFacts`, and one inserted `{links}` line in `PersonHero`.
- `src/features/people/PersonView.tsx` — **not assigned to any sub-project in the shared brief**; C claims it for the one `PersonLinks` Suspense that fills `PersonHero`'s new `links` slot. D adds `generateMetadata` to `src/app/people/[id]/page.tsx`, a different file, so no overlap is expected.
- `src/features/series/EpisodeView.tsx` — C only: `Suspense` added to the existing React import, two new imports, one new local async component, one inserted Suspense block after the Guest Stars row.
- `scripts/visual/shoot.mjs` — two `pagesToShoot.push(...)` calls immediately before `for (const def of pagesToShoot) {`; every sub-project appends at that same point.
- `scripts/visual/behavior.mjs` — checks 29–32 appended before `await browser.close();`, after whatever A (21–24) and B (25–28) already appended.
- `scripts/visual/README.md` — page count 16 → 18 and behavior count 20 → 24 are numeric bumps each sub-project also makes; resolve by summing the increments (final page count = 16 + each sub-project's new pages; final behavior count = 20 + all appended checks). The dated re-baseline paragraphs are independent and all of them are kept.
- `scripts/visual/baseline/*` — C re-baselines `movies-969681`, `movies-634649`, `series-51025`, `people-287`, `series-1399-season-1-episode-1` and adds `keywords-9715`, `networks-213`. A, B and D re-baseline overlapping detail slugs for their own sections. Because C merges last, the merge agent should re-shoot and re-diff once after the final merge rather than trusting any individual branch's PNGs, then re-baseline the union — reading the diffs first, as always. Two extra changes will appear at that point and are expected: `series-51025` gains its network row (B's `networks` mapping), and the keyword block moves below `RelatedTabs` (A's slot 10).
- `CLAUDE.md` — additive lines in the existing Layout / Data flow / Stack sections.

Files C owns exclusively, which no other sub-project touches: `src/lib/types/detail.ts`, `src/lib/tmdb/{keywords,externalIds,gallery,networks,certifications}.ts` and their tests and fixtures, `src/features/common/{KeywordChips,ExternalLinks,CertificationBadge,ImageGallery,Lightbox}.tsx`, `src/features/series/{NetworkRow,NetworkView}.tsx`, `src/features/media/KeywordView.tsx`, and both `app/keywords/[id]/*` and `app/networks/[id]/*` route trees.

---

## Self-review

**1. Spec coverage.**

- §3.2 `lib/tmdb/keywords.ts` — `getMovieKeywords` (reads `keywords`), `getTvKeywords` (reads `results`), `getKeyword` ✔ T2.
- §3.2 `lib/tmdb/externalIds.ts` — `getMovieExternalIds`, `getTvExternalIds`, `getPersonExternalIds` ✔ T3.
- §3.2 gallery ("server-safe part in a new `lib/tmdb/gallery.ts` to keep `images.ts` client-safe") — `getMovieImages`, `getTvImages`, `getEpisodeImages` ✔ T4; `images.ts` untouched ✔ (Global Constraints).
- §3.2 `lib/tmdb/networks.ts` `getNetwork` ✔ T4. §3.2 `lib/tmdb/certifications.ts` `getMovieCertification` (US, prefers type 3) and `getTvContentRating` (US) ✔ T4.
- §3.2 `detail.ts` types — `Keyword`, `ExternalLinks` (full URLs built in the mapper), `ImageInfo`, `MediaImages` (each list capped at 12, sorted by `vote_count` desc, in the mapper), `Certification` ✔ T1/T4. `Network` is declared temporarily in `detail.ts` because the brief assigns it to B's `crew.ts` ✔ T1 + Merge notes.
- §3.3 `/keywords/[id]?type=&page=` — `paths.keyword(id, { type?, page? })` ✔ T1; header from `getKeyword` with 404 → `notFound()` ✔ T8; grid from `discoverMovies({ keywordId })` / `discoverTvShows({ keywordId })` ✔ T8; `type` defaults to `movie` ✔ T8.
- §3.3 `/networks/[id]?page=` — `paths.network(id, page?)` ✔ T1; header from `getNetwork`, 404 → `notFound()`, grid from `discoverTvShows({ networkId })` ✔ T8.
- §3.4 slot 2 — `CertificationBadge`, `ExternalLinks` and (series) `NetworkRow` render inside `MovieFacts`/`SeriesFacts` ✔ T7. Slot 7 `ImageGallery` between Trailers and WatchProviders ✔ T7. Slot 11 `KeywordChips` after slot 10 ✔ T7. Episode stills after the guest-stars row ✔ T7. Person hero's `ExternalLinks` under the facts list ✔ T7.
- §3.5 C bullets — `KeywordChips` chips linking to `paths.keyword(id, { type })`, optional ✔ T5/T7; `ExternalLinks` icon links (react-icons: IMDb, Facebook, Instagram, X, globe) with `aria-label`s, nothing when all null ✔ T5; `ImageGallery` (server wrapper) + `Lightbox` (client, HeroUI `Modal`, prev/next buttons, ArrowLeft/ArrowRight, counter, `alt` from the title) ✔ T6; `NetworkRow` logos-or-names linking to `paths.network(id)` ✔ T5; `CertificationBadge` bordered text badge, nothing when null ✔ T5; `KeywordView`/`NetworkView` with routes, `loading.tsx`, `error.tsx`, following `GenreGridView` ✔ T8.
- §4 — new optional sections (keywords, external links, images, networks, certification) all catch/`console.warn`/render nothing behind their own `Suspense` ✔ T7; new required data (keyword header, network header) maps TMDB 404 to `notFound()` ✔ T8.
- §5 — every new mapper tested against a committed fixture with a leak check ✔ T2/T3/T4; new client component (lightbox keys) tested with RTL ✔ T6; `paths.test.ts` for both new builders ✔ T1; behavior harness (lightbox opens and closes) ✔ T9; pixel slugs `keywords-9715`, `networks-213` and re-baselined detail pages ✔ T9; `npm run build` lists both new routes and a `grep .next/static` proves the API key never reaches a client chunk ✔ T8.
- §6 — `CLAUDE.md` and `scripts/visual/README.md` updated ✔ T9/T10.

**2. Rulings on spec/brief tensions** (each is a deliberate decision, not a gap):

- **Facts slots vs. §3.4.** §3.4 puts the certification badge and links *inside* `MovieFacts`/`SeriesFacts`, but both need fetches and the Facts components are synchronous and unit-tested. Awaiting them in the view would block the page and break §4's optional-section contract. Resolved with optional `ReactNode` slot props filled by `Suspense`-wrapped async components in the views: the markup lands where §3.4 says, the fetch still streams, the Facts components stay pure. Cost: a `Suspense` element is truthy, so a title with no certification renders one empty, zero-height flex row.
- **Thumbnail strip vs. "reuse `components/Swiper.tsx`" (§3.5).** That component is a coverflow carousel of `Billboard`s typed `medias: MediaSummary[]` and is not in C's ownership list; adapting it would mean rewriting a shared file mid-program. The gallery uses `CastRow`'s existing `overflow-x-auto` row instead.
- **`getEpisodeImages` returns `ImageInfo[]`, not `MediaImages`.** TMDB's episode endpoint returns a single `stills` array; forcing it into `{ backdrops, posters }` would invent an empty list no caller wants.
- **`Network` ownership.** B owns the type (B maps it). C declares it temporarily in `detail.ts` so this worktree compiles, and `SeriesFacts` reads `show.networks` structurally through a delete-on-merge helper. In C's worktree the network row therefore renders nothing — stated explicitly in T7's smoke test and T9's re-baseline table so it is not mistaken for a bug.
- **No `Tooltip`.** §3.5 does not ask for one (`NetworkRow` is specified as "logos (or names when no logo) linking to `paths.network(id)`"), and adding one would turn a server-rendered row into a client component for a hover affordance and introduce a hover state into the pixel baseline. Network names are exposed via the link's `aria-label` and the logo's `alt` instead. `Chip` (certification) and `Modal` (lightbox) are the only HeroUI components used, both read from `mcp__heroui-react__get_component_docs` while writing this plan.
- **`paths.keyword` omits `type=movie`.** It is the route's default, so the canonical URL for a movie keyword stays `/keywords/9715`; asserted in T1's test.
- **`PersonView.tsx` is unassigned in the brief.** C claims it for one `Suspense`, because `PersonHero` is unit-tested synchronously and making it async would break its existing tests. Recorded in Merge notes.
- **`@heroui/react` is stubbed in two RTL tests.** React Aria's overlay needs `window.matchMedia` and `ResizeObserver`; jsdom has neither. The stub keeps C's own logic (open index, wrap-around stepping, counter, alt text) under unit test, and behavior check 31 exercises the real overlay — including Escape and the focus trap — in a browser.
- **`KeywordChips` does not cap the list.** TMDB returns ~19 keywords for the busiest fixture title and the chips wrap like the genre row above them; a silent cap would hide keywords with no affordance to reveal them.
- **Keyword/network pages keep a local `parsePage`.** The brief reserves `src/lib/params.ts` for D; each page carries the one-line note that D replaces it.

**3. Placeholder scan.** No "TBD", "TODO", "similar to Task N", "add error handling", or code step without code. Every test and every implementation is written out in full, including the two files that repeat the HeroUI stub (`Lightbox.test.tsx`, `ImageGallery.test.tsx`) and the near-identical `loading.tsx`/`error.tsx` pairs, whose differences are spelled out rather than implied. The two files described as "identical content to" an earlier file (`networks/[id]/loading.tsx`, `networks/[id]/error.tsx`) name the exact source file and the exact two differences, in the same style the genre-browse plan used.

**4. Type consistency.** `Keyword` flows `keywords.ts` (T2) → `KeywordChips` (T5) → both detail views (T7) → `KeywordView`'s heading (T8), always from the `@/lib/types` barrel. `ExternalLinks` (the type) is produced only by `mapExternalLinks` (T3) and consumed only by the `ExternalLinks` component (T5), which imports it aliased as `ExternalLinksData` to avoid shadowing its own name. `ImageInfo`/`MediaImages` flow `gallery.ts` (T4) → the views' `.backdrops` / flat stills (T7) → `ImageGallery` → `Lightbox` (T6); `getEpisodeImages` returns the flat form and `ImageGallery` takes `ImageInfo[]` in both cases, so there is no shape mismatch. `Certification` is produced by both certification mappers (T4) and consumed by `CertificationBadge` (T5) — `releaseDate` is `"YYYY-MM-DD"` precisely so the existing `formatDate` reads it. `Network` is produced by `mapNetwork` (T4) and consumed by `NetworkRow` (T5) and `NetworkView` (T8), always via the barrel. `paths.keyword`/`paths.network` (T1) are the only places either href is built, in `KeywordChips`, `NetworkRow` and the tests. `Paginated<MovieSummary>`/`Paginated<TvShowSummary>` from `discoverMovies`/`discoverTvShows` plug into `MediaGrid`'s `fetchItems: () => Promise<Paginated<MediaSummary>>` exactly as the genre pages already do. Names used across tasks — `stepIndex`, `topImages`, `GALLERY_LIMIT`, `CERTIFICATION_REGION`, `showNetworks`, `mapExternalLinks` — are spelled the same in every task that references them.
