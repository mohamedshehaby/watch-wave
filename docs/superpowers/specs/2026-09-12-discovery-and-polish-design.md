# Watch Wave: Discovery, Search Palette, Detail Depth, Quality

Date: 2026-09-12
Status: approved design, pending implementation plans
Baseline: `main` at f6d3a94 (all seven media-domains sub-projects merged)
Predecessor spec: `docs/superpowers/specs/2026-09-11-media-domains-design.md` (its architecture rules still bind)

## 1. Goal

Add every high-value feature that needs only TMDB, no database. MongoDB Atlas is
unreachable, so nothing in this program may read or write Prisma, and nothing may
depend on a signed-in session beyond what already exists (the favorites heart).

In scope:

- Trending page with day/week window, trending row on the home page, and a
  Similar/Recommended toggle on detail pages.
- Discover filters (sort, year, minimum rating, language, series status) on the
  genre pages.
- Command palette search (Ctrl/Cmd+K) with instant results.
- Popular people grid and key-crew rows (director, writers, creators).
- Keywords with keyword browse pages, external links, image galleries with a
  lightbox, networks with network browse pages, US certification.
- Quality: cards are real links, `notFound()` returns HTTP 404, validated page
  params, page metadata, sitemap and robots, "Recently viewed" row from
  localStorage, share button.

Non-goals: light theme (dark tokens are pinned in `globals.css`, and the previous
spec lists it as a non-goal), watchlist, user ratings, watch history, profiles,
anything touching Prisma, any redesign of existing pages.

## 2. Delivery: four sub-projects, in parallel

Each sub-project gets its own plan under `docs/superpowers/plans/`, its own branch
and git worktree under `.worktrees/`, and must pass `npm run lint`, `npx tsc
--noEmit`, `npm test -- --run`, `npm run build`, `npm run visual:behavior`, and the
pixel harness (re-baselined only for intentional changes) before it is merged.

| # | Sub-project | Branch | Output |
|---|---|---|---|
| A | Discovery | `feat/discovery` | `/trending`, home trending row, `RelatedTabs` (Similar/Recommended), `DiscoverFilters` on genre pages |
| B | Search palette and people | `feat/search-people` | `CommandPalette` + `/api/search`, `/people`, `KeyCrew` rows, People nav link |
| C | Detail depth | `feat/detail-depth` | `KeywordChips` + `/keywords/[id]`, `ExternalLinks`, `ImageGallery` + `Lightbox`, `NetworkRow` + `/networks/[id]`, `CertificationBadge` |
| D | Quality and polish | `feat/quality` | `MediaCard` as link, HTTP 404 for `notFound()`, shared `parsePage`, `generateMetadata` everywhere, `sitemap.ts`, `robots.ts`, `RecentlyViewed`, `ShareButton` |

All four branch from the integration branch `program/discovery-polish` (which holds
this spec and the four plans) and merge back into it in the order D, A, B, C. A
merge-resolution agent handles conflicts using the section order in §3.4, then
re-runs the full verify set and re-baselines the harness once per merge. When all
four are in, `program/discovery-polish` merges into `main` locally (no push).

## 3. Architecture

### 3.1 Rules carried over (binding)

- TMDB is fetched only in Server Components or Route Handlers through
  `tmdbFetch()`; raw types stay in `src/lib/tmdb/types.raw.ts`; mappers are pure
  and unit-tested against fixtures in `src/lib/tmdb/__fixtures__/`.
- Required data maps `TmdbError` 404 to `notFound()` and lets other errors reach
  the route's `error.tsx`. Optional sections catch, `console.warn`, render
  nothing, each behind its own `Suspense`.
- All hrefs come from `src/app/paths.ts`. Every new route gets a `paths.*` builder
  and a test in `paths.test.ts`.
- Client components never import from `src/lib/tmdb/*` except `images.ts`.
  Client-safe constants live in `src/lib/types/*`.
- HeroUI v3 only through the heroui-react MCP docs; `Heading` only supports
  `as="h2"`.
- Never rename `TMBD_*` env vars. Never expose `TMDB_API_KEY` to the client.
- Existing pages keep their current look except where a section is added.

### 3.2 New TMDB modules and types

| Module | Functions | Endpoint |
|---|---|---|
| `lib/tmdb/trending.ts` | `getTrending(type: TrendingType, window: TrendingWindow, page?)` returning `Paginated<MediaSummary>` for movie/tv and `Paginated<PersonSummary>` for person (two overloads or two functions `getTrendingMedia` / `getTrendingPeople`) | `/trending/{movie,tv,person}/{day,week}` |
| `lib/tmdb/recommendations.ts` | `getMovieRecommendations(id)`, `getTvRecommendations(id)` | `/movie/{id}/recommendations`, `/tv/{id}/recommendations` |
| `lib/tmdb/discover.ts` (extend) | `discoverMovies({ genreId?, keywordId?, page, sort, year, minRating, language })`, `discoverTvShows({ genreId?, keywordId?, networkId?, page, sort, year, minRating, language, status })` | `/discover/movie`, `/discover/tv` |
| `lib/tmdb/people.ts` (extend) | `getPopularPeople(page)` | `/person/popular` |
| `lib/tmdb/credits.ts` (extend) | `getMovieKeyCrew(id)` (jobs: Director, Writer, Screenplay, Story; dedupe by person, cap 6) | `/movie/{id}/credits` |
| `lib/tmdb/series.ts` (extend) | map `created_by` to `creators: CrewMember[]` and `networks: Network[]` on `TvShowDetails` | `/tv/{id}` |
| `lib/tmdb/keywords.ts` | `getMovieKeywords(id)`, `getTvKeywords(id)`, `getKeyword(id)` | `/movie/{id}/keywords` (`keywords`), `/tv/{id}/keywords` (`results`), `/keyword/{id}` |
| `lib/tmdb/externalIds.ts` | `getMovieExternalIds`, `getTvExternalIds`, `getPersonExternalIds` | `/{movie,tv,person}/{id}/external_ids` |
| `lib/tmdb/images.ts` (extend, server-safe part in a new `lib/tmdb/gallery.ts` to keep `images.ts` client-safe) | `getMovieImages(id)`, `getTvImages(id)`, `getEpisodeImages(seriesId, season, episode)` | `/{movie,tv}/{id}/images`, `/tv/{id}/season/{n}/episode/{e}/images` |
| `lib/tmdb/networks.ts` | `getNetwork(id)` | `/network/{id}` |
| `lib/tmdb/certifications.ts` | `getMovieCertification(id)` (US entry of `release_dates`, prefer type 3 theatrical), `getTvContentRating(id)` (US entry of `content_ratings`) | `/movie/{id}/release_dates`, `/tv/{id}/content_ratings` |

New types in `src/lib/types/`:

```ts
// discover.ts (client-safe)
export type DiscoverSort = "popularity" | "rating" | "newest";
export type TvStatusFilter = "returning" | "ended";
export interface DiscoverQuery {
  page?: number;
  sort?: DiscoverSort;        // default "popularity"
  year?: number;              // 1900..currentYear+1
  minRating?: number;         // 1..9, integer; implies vote_count.gte=100
  language?: string;          // ISO 639-1, from DISCOVER_LANGUAGES
  status?: TvStatusFilter;    // tv only
}
export const DISCOVER_LANGUAGES: { code: string; label: string }[]; // en, es, fr, de, it, ja, ko, hi, ar, pt, zh
export const DEFAULT_DISCOVER_QUERY: Required<Pick<DiscoverQuery, "page" | "sort">>;

// trending.ts (client-safe)
export type TrendingType = "movie" | "tv" | "person";
export type TrendingWindow = "day" | "week";

// person.ts (extend)
export interface PersonSummary { id: number; name: string; profilePath: string | null; knownForDepartment: string | null; knownFor: string[] }
export interface CrewMember { id: number; name: string; job: string; profilePath: string | null }

// detail.ts (new)
export interface Keyword { id: number; name: string }
export interface ExternalLinks { imdb: string | null; facebook: string | null; instagram: string | null; twitter: string | null; homepage: string | null } // full URLs, built in the mapper
export interface ImageInfo { path: string; width: number; height: number; aspectRatio: number }
export interface MediaImages { backdrops: ImageInfo[]; posters: ImageInfo[] } // each capped at 12, sorted by vote_count desc, in the mapper
export interface Network { id: number; name: string; logoPath: string | null }
export interface Certification { rating: string | null; releaseDate: string | null }
```

Sort mapping in the mapper: movies `popularity` → `popularity.desc`, `rating` →
`vote_average.desc` with `vote_count.gte=200`, `newest` → `primary_release_date.desc`
with `primary_release_date.lte=today`; series use `first_air_date.desc` /
`first_air_date.lte=today`. Year maps to `primary_release_year` /
`first_air_date_year`. Status maps to `with_status=0` (returning) / `3` (ended).
`minRating` maps to `vote_average.gte` plus `vote_count.gte=100`.

### 3.3 Routes and paths

| Route | Owner | `paths` builder | Notes |
|---|---|---|---|
| `/trending?type=movie|tv|person&window=day|week&page=` | A | `trending({ type?, window?, page? })` | Unknown `type`/`window` fall back to defaults (movie, day), never `notFound()`. Person results use `PersonCard`. |
| `/movies/genre/[id]?page&sort&year&rating&lang` | A | `movieGenre(id, query?: DiscoverQuery)` (replaces the `(id, page?)` signature; update all callers and tests) | Invalid filter values are dropped server-side (zod `safeParse` per field), never `notFound()`. |
| `/series/genre/[id]?page&sort&year&rating&lang&status` | A | `seriesGenre(id, query?: DiscoverQuery)` | same |
| `/api/search?q=&page=` | B | none (fetched by the palette) | Route Handler, `searchMulti` server-side, returns `Paginated<SearchHit>` JSON, `Cache-Control: public, s-maxage=60`. Blank `q` returns an empty page, HTTP 200. Query longer than 100 chars is truncated. |
| `/people?page=` | B | `people(page?)` | Popular people grid, `PersonCard`, `Pagination`. |
| `/keywords/[id]?type=movie|tv&page=` | C | `keyword(id, { type?, page? })` | Header from `getKeyword`, 404 when unknown; grid from `discoverMovies({ keywordId })` / `discoverTvShows({ keywordId })`; `type` defaults to `movie`. |
| `/networks/[id]?page=` | C | `network(id, page?)` | Header from `getNetwork`, 404 when unknown; grid from `discoverTvShows({ networkId })`. |
| `sitemap.xml`, `robots.txt` | D | none | `app/sitemap.ts` lists `/`, `/movies`, `/series`, `/people`, `/trending`, `/search`, every `?list=` kind, and every genre page for both media types. `app/robots.ts` allows all, disallows `/api/`, `/auth`, `/profiles`, `/favorites`, points at the sitemap. Base URL from `NEXT_PUBLIC_SITE_URL` with fallback `http://localhost:3000`. |

### 3.4 Detail page section order (binding for merge resolution)

Movie and series detail `Container` children, top to bottom:

1. `GenreChips`
2. `MovieFacts` / `SeriesFacts`, which now also render `CertificationBadge` (C), `ExternalLinks` (C), and for series `NetworkRow` (C)
3. `KeyCrew` (B)
4. `SeasonPicker` (series only)
5. `CastRow`
6. `Trailers`
7. `ImageGallery` (C)
8. `WatchProviders`
9. `Reviews`
10. `RelatedTabs` (A) replacing the existing Similar grid
11. `KeywordChips` (C)
12. `CollectionGrid` (movies only)

The hero area (after `Billboard`) holds `DetailFavoriteButton` then `ShareButton`
(D) in one flex row. `RecordRecentlyViewed` (D) is mounted as the first child of
each detail view and renders nothing.

Episode view gains `ImageGallery` (stills, C) after its guest-stars row. Person
hero gains `ExternalLinks` (C) under the facts list.

### 3.5 Components by sub-project

**A: Discovery**

- `features/media/TrendingView.tsx` (server): reads `type`, `window`, `page`;
  renders `TrendingToggle` (client, two `Tabs` strips: type and window, both
  URL-driven via `router.push(paths.trending(...))`), then `MediaCard` grid or
  `PersonCard` grid, then `Pagination`.
- Home: add a `MediaGrid` titled "Trending This Week" from
  `getTrendingMedia("movie", "week")` as the first row inside `Container`, linking
  to `paths.trending({ type: "movie", window: "week" })`.
- `features/media/RelatedTabs.tsx` (client shell around two server-rendered
  grids passed as `children`/props): HeroUI `Tabs` "Similar" / "Recommended";
  each grid is optional; if only one has items render it without tabs; if neither,
  render nothing. Fetching stays in the server view with `Promise.allSettled`.
- `features/media/DiscoverFilters.tsx` (client): `Select` for sort, year (current
  year down to 1950), rating (any, 5+, 6+, 7+, 8+), language, and for series
  status; a "Reset" link. Every change pushes the new URL with `page` reset to 1.
  Values come from `DiscoverQuery` parsed on the server and passed as props.
- Navbar: add "Trending" link between the brand and Movies.

**B: Search palette and people**

- `features/search/CommandPalette.tsx` (client): opened by Ctrl+K / Cmd+K and by
  a `kbd` hint button rendered inside the existing desktop `SearchBox` slot;
  HeroUI `Modal` with a text field, results list of up to 8 `SearchHit`s
  (poster/profile thumb, title, year, kind label), arrow keys move the active
  row, Enter navigates via `router.push`, Escape closes. Input debounced 250 ms;
  fetch through TanStack `useQuery` keyed by the query, `staleTime` 60 s, disabled
  for blank input. "Search all results for …" row at the bottom goes to
  `paths.search(q)`.
- `app/api/search/route.ts` as in §3.3.
- `features/people/PersonCard.tsx`: extract from `SearchResults` if a person card
  already exists there; otherwise create it and use it in both places.
- `features/people/PeopleView.tsx` + `app/people/page.tsx` (`force-dynamic` not
  needed; static with `revalidate` inherited from `tmdbFetch`).
- `features/common/KeyCrew.tsx`: "Directed by", "Written by" (movies, from
  `getMovieKeyCrew`), "Created by" (series, from `TvShowDetails.creators`); names
  link to `paths.person(id)`. Optional section.
- Navbar: add "People" link after "Tv Shows", before "Torrent Search".

**C: Detail depth**

- `features/common/KeywordChips.tsx`: chips linking to
  `paths.keyword(id, { type })`. Optional.
- `features/common/ExternalLinks.tsx`: icon links (react-icons: IMDb, Facebook,
  Instagram, X, globe) with `aria-label`s; render nothing when all null.
- `features/common/ImageGallery.tsx` (server wrapper) + `Lightbox.tsx` (client,
  HeroUI `Modal`, prev/next buttons, ArrowLeft/ArrowRight keys, image counter,
  `alt` from title). Gallery shows backdrops as a horizontal `Swiper` row of
  thumbnails (reuse `components/Swiper.tsx`), click opens the lightbox at that
  index.
- `features/series/NetworkRow.tsx`: logos (or names when no logo) linking to
  `paths.network(id)`.
- `features/common/CertificationBadge.tsx`: bordered text badge, e.g. "PG-13" or
  "TV-MA"; nothing when null.
- `features/media/KeywordView.tsx`, `features/series/NetworkView.tsx` with their
  routes, `loading.tsx`, `error.tsx`, following `GenreGridView`.

**D: Quality and polish**

- `MediaCard`: the outer `div onClick` becomes a `next/link` `Link` with
  `href={mediaHref(media)}`, keeping every class and the hover behavior. The
  favorites overlay calls `e.preventDefault(); e.stopPropagation()`. The behavior
  harness link-count checks are updated to the new counts.
- HTTP 404: `/movies/0`, `/series/0`, `/people/0`, unknown `?list=`, unknown genre,
  unknown season/episode must return status 404. Root cause is
  `src/app/loading.tsx` streaming a 200 before the page throws; remove it and give
  each route group that lacks one its own `loading.tsx` skeleton. Add a behavior
  check that asserts the status code with `page.goto` response.
- `src/lib/params.ts`: `parsePage(raw)` (the implementation now in the genre
  pages) and `parseId(raw): number | null` (`/^\d+$/`), used by every list, genre,
  search, trending, people, keyword and network page.
- Metadata: `generateMetadata` on movie, series, season, episode, person, genre,
  search, trending, people pages. Title pattern `"<Name> | Watch Wave"`,
  description = overview or a fixed sentence, `openGraph.images` = backdrop
  `w780` when present. Detail pages reuse the same fetch (Next dedupes `fetch`
  within a request). A 404 from the fetch inside `generateMetadata` returns the
  default metadata, never throws.
- `app/sitemap.ts`, `app/robots.ts` as in §3.3.
- `features/media/RecentlyViewed.tsx` (client): reads localStorage key
  `ww:recent:v1`, an array of `MediaSummary & { viewedAt: string }` (max 12,
  newest first, deduped by `mediaType:id`); renders a `MediaGrid`-styled row
  titled "Recently Viewed" on the home page under the trending row; renders
  nothing until hydrated and nothing when empty, so the pixel baseline for a fresh
  browser context is unchanged. Wrap every storage access in try/catch.
- `features/media/RecordRecentlyViewed.tsx` (client, renders null): mounted in
  both detail views with the page's `MediaSummary`; writes on mount.
- `features/common/ShareButton.tsx` (client): uses `navigator.share({ title, url })`
  when available, otherwise `navigator.clipboard.writeText(url)` and a HeroUI
  toast (or a 2 s inline "Link copied" label if HeroUI v3 has no toast); icon
  button with `aria-label="Share"`.

## 4. Error handling

Unchanged from the predecessor spec: required data → `notFound()` on TMDB 404,
route `error.tsx` otherwise; optional sections catch, `console.warn`, render
nothing. New optional sections: recommendations, key crew, keywords, external
links, images, networks, certification, trending row on home. New required data:
keyword header, network header, trending page list, people page list.

The `/api/search` route maps any `TmdbError` to `{ error: "upstream" }` with
status 502, and the palette shows "Search is unavailable" instead of results.

## 5. Testing bar

- Vitest: every new mapper against a committed fixture (fixtures must not contain
  the API key); every new client component with RTL (palette keyboard flow,
  filters push the right URL, lightbox keys, share fallback, recently-viewed
  read/write, tabs fallback when one side is empty); `paths.test.ts` for every
  new builder; `params.test.ts`.
- Behavior harness (`scripts/visual/behavior.mjs`): palette opens with Cmd+K and
  navigates on Enter; filters change the URL and the grid; RelatedTabs switch;
  MediaCard is an anchor and opens on middle-click/Enter; 404 status; lightbox
  opens and closes; share button copies (clipboard permission granted in the
  harness context).
- Pixel harness: new slugs `trending`, `people`, `keywords-9715` (superhero,
  movies), `networks-213` (Netflix); existing detail baselines are re-baselined
  after reading the diff PNGs and confirming only the intended sections changed.
- `npm run build` must list every new route; client chunks must not contain
  `TMDB_API_KEY` (grep `.next/static`).

## 6. Documentation

Each sub-project updates `CLAUDE.md` (routes list, `lib/tmdb` module list, data
flow notes for its optional/required sections, the 3.4 section order once A, B
and C are merged) and `scripts/visual/README.md` (new slugs and fixed ids).
