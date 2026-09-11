# Domain Split Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the shared `Media` layer with typed movie and series domains backed by a new `lib/tmdb` client, add Vitest, and move the visual harness into the repo, with the rendered app unchanged except for two deliberate bug fixes.

**Architecture:** A single typed TMDB client (`lib/tmdb/client.ts`) builds URLs with `URLSearchParams` and caches through `fetch`'s data cache. Domain modules (`movies.ts`, `series.ts`) export pure mapper functions (unit-tested against recorded fixtures) plus async getters. UI moves from `features/media` + `features/mediaDetails` into `features/media` (shared card/grid), `features/common` (videos), `features/movies`, and `features/series`. Pages only compose feature views.

**Tech Stack:** Next 16 App Router, React 19, TypeScript 5.9, HeroUI v3, Tailwind 4, Vitest 3 + React Testing Library + jsdom, Playwright (harness only).

**Spec:** `docs/superpowers/specs/2026-09-11-media-domains-design.md` (sections 3, 6, 7 and the sub-project 1 row of section 2).

## Global Constraints

- Branch off `main` (`c9a0336` or later): `git checkout -b feat/domain-split main`. Never commit to `main`.
- Env var names stay exactly `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY` (the `TMBD` spelling is intentional and matches `.env` and Vercel).
- `MediaType` is the string union `"movie" | "tv"` everywhere (TMDB's own values). The old `"movie" | "series"` prop values are removed.
- Every internal href comes from `src/app/paths.ts`.
- Nothing outside `src/lib/tmdb` imports from `src/lib/tmdb/types.raw.ts`.
- Component naming: `*Hero` top banner, `*View` page-level composition, `*Row` horizontal scroller, `*List` vertical list, `*Grid` paginated grid.
- Rendered output must stay pixel-identical to `main` on every page except two intentional fixes: (1) series detail pages now show the show's name in the billboard (the old mapper read `title`, which TMDB TV responses do not have), (2) the "Airing Today Series" home link no longer 404s. Both get a deliberate baseline update in Task 10.
- Do not touch CLAUDE.md "Known quirks" other than the two this plan fixes (double `?` URLs, hardcoded image URLs); remove those two entries in Task 11.
- Commit after every task with the message given in the task. Commit trailer on every commit:
  ```
  Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Task 9 and Task 10 also run `npm run build` and the visual harness.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `vitest.config.ts`, `vitest.setup.ts` | test runner, jsdom, `@/` alias, jest-dom matchers | 1 |
| `src/app/paths.ts` | all internal hrefs; gains person/season/episode/search/genre/favorites | 1 |
| `src/app/paths.test.ts` | href tests | 1 |
| `src/lib/tmdb/client.ts` | `tmdbFetch(path, params)`: URL building, api_key, revalidate, `TmdbError` | 2 |
| `src/lib/tmdb/client.test.ts` | URL/params/error tests with mocked `fetch` | 2 |
| `src/lib/tmdb/images.ts` | `posterUrl`, `backdropUrl`, `profileUrl`, `stillUrl`, `logoUrl` | 2 |
| `src/lib/tmdb/images.test.ts` | | 2 |
| `src/lib/tmdb/types.raw.ts` | raw TMDB shapes used by mappers | 3 |
| `src/lib/types/common.ts`, `movie.ts`, `series.ts`, `index.ts` | domain types | 3 |
| `src/lib/tmdb/genres.ts` | `getMovieGenreMap()`, `getTvGenreMap()` via React `cache` | 3 |
| `src/lib/tmdb/genres.test.ts` | | 3 |
| `src/lib/tmdb/__fixtures__/*.json` | recorded TMDB responses | 4, 5 |
| `src/lib/tmdb/movies.ts` | `MOVIE_LISTS`, `mapMovieSummary`, `mapMovieDetails`, `getMovies`, `getMovieDetails`, `getMovieVideos`, `getSimilarMovies` | 4 |
| `src/lib/tmdb/movies.test.ts` | | 4 |
| `src/lib/tmdb/series.ts` | `TV_LISTS`, `mapTvShowSummary`, `mapTvShowDetails`, `getTvShows`, `getTvShowDetails`, `getTvShowVideos`, `getSimilarTvShows` | 5 |
| `src/lib/tmdb/series.test.ts` | | 5 |
| `src/features/media/MediaCard.tsx` | shared card, `mediaType` prop, image via `images.ts` | 6 |
| `src/features/media/MediaCard.test.tsx` | | 6 |
| `src/features/media/MediaGrid.tsx` | renamed `MediaUiList`, `mediaType: MediaType` | 6 |
| `src/components/Billboard.tsx`, `Swiper.tsx`, `Slider.tsx` | typed to `MediaSummary`, `mediaType` prop, image via `images.ts` | 6 |
| `src/features/common/VideoGrid.tsx`, `VideoItem.tsx` | moved from `features/mediaDetails`, take `videos` as a prop | 7 |
| `src/features/movies/MovieDetailsView.tsx` | composition for `/movies/[id]` | 7 |
| `src/features/series/SeriesDetailsView.tsx` | composition for `/series/[id]` | 7 |
| `src/app/page.tsx`, `movies/page.tsx`, `series/page.tsx`, `movies/[id]/page.tsx`, `series/[id]/page.tsx` | rewired to `lib/tmdb` and views, no `@ts-ignore` | 8 |
| `src/lib/queries/apiMovies.ts`, `apiSeries.ts`, `apiEndPoints.ts`, `fetchClient.ts`, `src/features/mediaDetails/`, `src/utils/functions.ts` | deleted | 8 |
| `scripts/visual/shoot.mjs`, `diff.mjs`, `behavior.mjs`, `baseline/` | in-repo visual harness | 10 |
| `CLAUDE.md`, `.claude/skills/verify/SKILL.md` | docs and verify skill | 11 |

---

### Task 1: Vitest setup and `paths.ts`

**Files:**
- Create: `vitest.config.ts`, `vitest.setup.ts`, `src/app/paths.test.ts`
- Modify: `package.json` (scripts, devDependencies), `src/app/paths.ts`, `eslint.config.mjs`, `tsconfig.json`

**Interfaces:**
- Produces: `paths.movies(list?)`, `paths.series(list?)`, `paths.movieDetails(id)`, `paths.seriesDetails(id)`, `paths.person(id)`, `paths.season(seriesId, n)`, `paths.episode(seriesId, n, e)`, `paths.search(q, page?)`, `paths.movieGenre(id, page?)`, `paths.seriesGenre(id, page?)`, `paths.favorites()`. `id` params accept `string | number`.

- [x] **Step 1: Install test dependencies**

```bash
npm install -D vitest@3 @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event
```

- [x] **Step 2: Add config files**

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    clearMocks: true,
    env: {
      TMBD_BASE_URL: "https://api.themoviedb.org/3",
      TMBD_IMAGE_BASE_URL: "https://image.tmdb.org/t/p",
      TMDB_API_KEY: "test-key",
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
```

`vitest.setup.ts`:
```ts
import "@testing-library/jest-dom/vitest";
```

`package.json` scripts: add `"test": "vitest"` (so `npm test -- --run` is one-shot and `npm test` is watch mode).

`eslint.config.mjs`: add `"vitest.config.ts"` is fine to lint; nothing to change unless lint complains about `__dirname` (it is CommonJS-safe under `esModuleInterop`; if ESLint flags it, switch to `new URL("./src", import.meta.url).pathname`).

`tsconfig.json`: add `"vitest.config.ts"` and `"vitest.setup.ts"` to `include`, and `"types": ["vitest/globals"]` is NOT used; tests import from `vitest` explicitly.

- [x] **Step 3: Write the failing paths test**

`src/app/paths.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { paths } from "@/app/paths";

describe("paths", () => {
  it("builds list routes with and without a list", () => {
    expect(paths.movies()).toBe("/movies");
    expect(paths.movies("popular")).toBe("/movies?list=popular");
    expect(paths.series()).toBe("/series");
    expect(paths.series("on_the_air")).toBe("/series?list=on_the_air");
  });

  it("builds detail routes from string or number ids", () => {
    expect(paths.movieDetails(969681)).toBe("/movies/969681");
    expect(paths.seriesDetails("51025")).toBe("/series/51025");
    expect(paths.person(287)).toBe("/people/287");
  });

  it("builds season and episode routes", () => {
    expect(paths.season(51025, 2)).toBe("/series/51025/season/2");
    expect(paths.episode(51025, 2, 5)).toBe("/series/51025/season/2/episode/5");
  });

  it("builds search and genre routes with encoding and optional page", () => {
    expect(paths.search("star wars")).toBe("/search?q=star%20wars");
    expect(paths.search("x", 3)).toBe("/search?q=x&page=3");
    expect(paths.movieGenre(28)).toBe("/movies/genre/28");
    expect(paths.movieGenre(28, 2)).toBe("/movies/genre/28?page=2");
    expect(paths.seriesGenre(18)).toBe("/series/genre/18");
  });

  it("builds static routes", () => {
    expect(paths.home()).toBe("/");
    expect(paths.auth()).toBe("/auth");
    expect(paths.profiles()).toBe("/profiles");
    expect(paths.favorites()).toBe("/favorites");
  });
});
```

- [x] **Step 4: Run it, expect failure**

Run: `npm test -- --run src/app/paths.test.ts`
Expected: FAIL (`paths.person is not a function`, and `paths.series()` type error).

- [x] **Step 5: Implement `paths.ts`**

```ts
type Id = string | number;

const withPage = (base: string, page?: number) =>
  page && page > 1 ? `${base}${base.includes("?") ? "&" : "?"}page=${page}` : base;

export const paths = {
  home: () => "/",
  auth: () => "/auth",
  profiles: () => "/profiles",
  favorites: () => "/favorites",
  movies: (list?: string) => (list ? `/movies?list=${list}` : "/movies"),
  series: (list?: string) => (list ? `/series?list=${list}` : "/series"),
  movieDetails: (id: Id) => `/movies/${id}`,
  seriesDetails: (id: Id) => `/series/${id}`,
  season: (seriesId: Id, seasonNumber: number) =>
    `/series/${seriesId}/season/${seasonNumber}`,
  episode: (seriesId: Id, seasonNumber: number, episodeNumber: number) =>
    `/series/${seriesId}/season/${seasonNumber}/episode/${episodeNumber}`,
  person: (id: Id) => `/people/${id}`,
  search: (query: string, page?: number) =>
    withPage(`/search?q=${encodeURIComponent(query)}`, page),
  movieGenre: (genreId: Id, page?: number) =>
    withPage(`/movies/genre/${genreId}`, page),
  seriesGenre: (genreId: Id, page?: number) =>
    withPage(`/series/genre/${genreId}`, page),
};
```

- [x] **Step 6: Run tests, lint, tsc**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`
Expected: 5 tests pass, lint and tsc clean (existing callers pass string ids, still valid).

- [x] **Step 7: Commit**

```bash
git add package.json package-lock.json vitest.config.ts vitest.setup.ts tsconfig.json src/app/paths.ts src/app/paths.test.ts
git commit -m "test: add Vitest and cover paths; add person/season/episode/search/genre/favorites paths"
```

---

### Task 2: `lib/tmdb/client.ts` and `images.ts`

**Files:**
- Create: `src/lib/tmdb/client.ts`, `src/lib/tmdb/client.test.ts`, `src/lib/tmdb/images.ts`, `src/lib/tmdb/images.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export class TmdbError extends Error { status: number; url: string }
  export async function tmdbFetch<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T>
  export function posterUrl(path: string | null | undefined, size?: "w342" | "w500" | "original"): string | null
  export function backdropUrl(path, size?: "w780" | "w1280" | "original"): string | null
  export function profileUrl(path, size?: "w185" | "h632" | "original"): string | null
  export function stillUrl(path, size?: "w300" | "original"): string | null
  export function logoUrl(path, size?: "w92" | "w185" | "original"): string | null
  ```
  `tmdbFetch` throws `TmdbError` on non-2xx. 404 must be distinguishable (`status === 404`) so pages can call `notFound()`.

- [x] **Step 1: Write failing client tests**

`src/lib/tmdb/client.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { TmdbError, tmdbFetch } from "@/lib/tmdb/client";

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("tmdbFetch", () => {
  it("builds the URL from base, path, api_key, default language and params", async () => {
    const fetchMock = mockFetch(200, { ok: true });
    await tmdbFetch("/movie/popular", { page: 2 });
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.origin + url.pathname).toBe("https://api.themoviedb.org/3/movie/popular");
    expect(url.searchParams.get("api_key")).toBe("test-key");
    expect(url.searchParams.get("language")).toBe("en-US");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.search.startsWith("?&")).toBe(false);
  });

  it("omits undefined params", async () => {
    const fetchMock = mockFetch(200, {});
    await tmdbFetch("/tv/1", { page: undefined });
    expect(new URL(fetchMock.mock.calls[0][0] as string).searchParams.has("page")).toBe(false);
  });

  it("passes a 24h revalidate hint", async () => {
    const fetchMock = mockFetch(200, {});
    await tmdbFetch("/movie/1");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ next: { revalidate: 86400 } });
  });

  it("returns parsed JSON", async () => {
    mockFetch(200, { id: 7 });
    await expect(tmdbFetch<{ id: number }>("/movie/7")).resolves.toEqual({ id: 7 });
  });

  it("throws TmdbError with status on non-2xx", async () => {
    mockFetch(404, { status_message: "not found" });
    const err = await tmdbFetch("/movie/0").catch((e) => e);
    expect(err).toBeInstanceOf(TmdbError);
    expect(err.status).toBe(404);
    expect(err.url).toContain("/movie/0");
    expect(err.url).not.toContain("test-key");
  });
});
```

- [x] **Step 2: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/client.test.ts`
Expected: FAIL, module not found.

- [x] **Step 3: Implement `client.ts`**

```ts
export const TMDB_REVALIDATE_SECONDS = 24 * 60 * 60;

export class TmdbError extends Error {
  status: number;
  url: string;
  constructor(status: number, url: string) {
    super(`TMDB request failed with ${status}: ${url}`);
    this.name = "TmdbError";
    this.status = status;
    this.url = url;
  }
}

type Params = Record<string, string | number | undefined>;

function baseUrl() {
  const base = process.env.TMBD_BASE_URL;
  if (!base) throw new Error("TMBD_BASE_URL is not set");
  return base.replace(/\/$/, "");
}

function apiKey() {
  const key = process.env.TMDB_API_KEY;
  if (!key) throw new Error("TMDB_API_KEY is not set");
  return key;
}

export function buildUrl(path: string, params: Params = {}) {
  const url = new URL(`${baseUrl()}${path.startsWith("/") ? path : `/${path}`}`);
  url.searchParams.set("api_key", apiKey());
  url.searchParams.set("language", "en-US");
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url;
}

export async function tmdbFetch<T>(path: string, params: Params = {}): Promise<T> {
  const url = buildUrl(path, params);
  const response = await fetch(url.toString(), {
    method: "GET",
    headers: { "Content-Type": "application/json" },
    next: { revalidate: TMDB_REVALIDATE_SECONDS },
  });
  if (!response.ok) {
    url.searchParams.delete("api_key");
    throw new TmdbError(response.status, url.toString());
  }
  return (await response.json()) as T;
}
```

- [x] **Step 4: Write failing images tests**

`src/lib/tmdb/images.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { backdropUrl, logoUrl, posterUrl, profileUrl, stillUrl } from "@/lib/tmdb/images";

describe("images", () => {
  it("joins base, size and path", () => {
    expect(posterUrl("/abc.jpg")).toBe("https://image.tmdb.org/t/p/w500/abc.jpg");
    expect(posterUrl("/abc.jpg", "w342")).toBe("https://image.tmdb.org/t/p/w342/abc.jpg");
    expect(backdropUrl("/b.jpg")).toBe("https://image.tmdb.org/t/p/original/b.jpg");
    expect(profileUrl("/p.jpg")).toBe("https://image.tmdb.org/t/p/w185/p.jpg");
    expect(stillUrl("/s.jpg")).toBe("https://image.tmdb.org/t/p/w300/s.jpg");
    expect(logoUrl("/l.png")).toBe("https://image.tmdb.org/t/p/w92/l.png");
  });

  it("returns null for missing paths", () => {
    expect(posterUrl(null)).toBeNull();
    expect(backdropUrl(undefined)).toBeNull();
    expect(posterUrl("")).toBeNull();
  });
});
```

- [x] **Step 5: Implement `images.ts`**

```ts
type ImagePath = string | null | undefined;

function imageBase() {
  const base = process.env.TMBD_IMAGE_BASE_URL;
  if (!base) throw new Error("TMBD_IMAGE_BASE_URL is not set");
  return base.replace(/\/$/, "");
}

function build(path: ImagePath, size: string) {
  if (!path) return null;
  return `${imageBase()}/${size}${path.startsWith("/") ? path : `/${path}`}`;
}

export const posterUrl = (path: ImagePath, size: "w342" | "w500" | "original" = "w500") => build(path, size);
export const backdropUrl = (path: ImagePath, size: "w780" | "w1280" | "original" = "original") => build(path, size);
export const profileUrl = (path: ImagePath, size: "w185" | "h632" | "original" = "w185") => build(path, size);
export const stillUrl = (path: ImagePath, size: "w300" | "original" = "w300") => build(path, size);
export const logoUrl = (path: ImagePath, size: "w92" | "w185" | "original" = "w92") => build(path, size);
```

Note: the current UI uses `w500` for card backdrops and `original` for the billboard. Task 6 calls `backdropUrl(path, "w500")` for the card to keep pixels identical.

- [x] **Step 6: Run tests, lint, tsc; commit**

Run: `npm test -- --run src/lib/tmdb && npm run lint && npx tsc --noEmit`
Expected: 7 tests pass.

```bash
git add src/lib/tmdb/client.ts src/lib/tmdb/client.test.ts src/lib/tmdb/images.ts src/lib/tmdb/images.test.ts
git commit -m "feat(tmdb): typed client with correct URL building and image URL helpers"
```

---

### Task 3: Domain types, raw types, genre maps

**Files:**
- Create: `src/lib/tmdb/types.raw.ts`, `src/lib/types/common.ts`, `src/lib/types/movie.ts`, `src/lib/types/series.ts`, `src/lib/tmdb/genres.ts`, `src/lib/tmdb/genres.test.ts`
- Modify: `src/lib/types/index.ts` (becomes a barrel)

**Interfaces:**
- Produces domain types (below) and `getMovieGenreMap(): Promise<GenreMap>`, `getTvGenreMap(): Promise<GenreMap>` where `type GenreMap = ReadonlyMap<number, string>`.
- The old `Media`, `MediaDetails`, `MediaList`, `MovieDetails`, `TvShowDetails` exports are kept in `index.ts` as aliases until Task 8 deletes their last consumers; `Media` becomes an alias of `MediaSummary`.

- [x] **Step 1: Write domain types**

`src/lib/types/common.ts`:
```ts
export type MediaType = "movie" | "tv";

export interface Genre {
  id: number;
  name: string;
}

export interface Video {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
  publishedAt: string;
}

export interface ProductionCompany {
  id: number;
  name: string;
  originCountry: string;
  logoPath: string | null;
}

/** Fields every card, row and billboard needs, shared by movies and series. */
export interface MediaSummary {
  mediaType: MediaType;
  id: number;
  title: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string;
  rating: number;
  genres: string[];
}

export interface Paginated<T> {
  items: T[];
  page: number;
  totalPages: number;
  totalResults: number;
}
```

`src/lib/types/movie.ts`:
```ts
import { MediaSummary, ProductionCompany } from "./common";

export interface MovieSummary extends MediaSummary {
  mediaType: "movie";
}

export interface MovieDetails extends MovieSummary {
  originalTitle: string;
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  runtime: number | null;
  tagline: string | null;
}
```

`src/lib/types/series.ts`:
```ts
import { MediaSummary, ProductionCompany } from "./common";

export interface TvShowSummary extends MediaSummary {
  mediaType: "tv";
}

export interface Season {
  id: number;
  name: string;
  overview: string;
  seasonNumber: number;
  episodeCount: number;
  airDate: string | null;
  posterPath: string | null;
}

export interface TvShowDetails extends TvShowSummary {
  originalTitle: string;
  homepage: string | null;
  productionCompanies: ProductionCompany[];
  seasons: Season[];
  numberOfEpisodes: number;
  numberOfSeasons: number;
  tagline: string | null;
}
```

`src/lib/types/index.ts` (replace the whole file):
```ts
export * from "./common";
export * from "./movie";
export * from "./series";

// Transitional aliases, removed in Task 8.
import type { MediaSummary, Paginated } from "./common";
export type Media = MediaSummary;
export type MediaList = { medias: MediaSummary[]; totalPages: number };
export type MediaDetails = MediaSummary & {
  originalTitle: string;
  homepage: string | null;
};
export type { Paginated as MediaPage };
```

- [x] **Step 2: Write raw TMDB types**

`src/lib/tmdb/types.raw.ts`:
```ts
export interface RawGenre { id: number; name: string }
export interface RawGenreList { genres: RawGenre[] }

export interface RawPaginated<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export interface RawMovieSummary {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  vote_average: number;
  genre_ids: number[];
}

export interface RawTvSummary {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date?: string;
  vote_average: number;
  genre_ids: number[];
}

export interface RawProductionCompany {
  id: number;
  name: string;
  origin_country: string;
  logo_path: string | null;
}

export interface RawMovieDetails extends Omit<RawMovieSummary, "genre_ids"> {
  genres: RawGenre[];
  original_title: string;
  homepage: string | null;
  production_companies: RawProductionCompany[];
  runtime: number | null;
  tagline: string | null;
}

export interface RawSeason {
  id: number;
  name: string;
  overview: string;
  season_number: number;
  episode_count: number;
  air_date: string | null;
  poster_path: string | null;
}

export interface RawTvDetails extends Omit<RawTvSummary, "genre_ids"> {
  genres: RawGenre[];
  original_name: string;
  homepage: string | null;
  production_companies: RawProductionCompany[];
  seasons: RawSeason[];
  number_of_episodes: number;
  number_of_seasons: number;
  tagline: string | null;
}

export interface RawVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
  published_at: string;
}
export interface RawVideoList { id: number; results: RawVideo[] }
```

- [x] **Step 3: Write failing genres test**

`src/lib/tmdb/genres.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { getMovieGenreMap, getTvGenreMap } from "@/lib/tmdb/genres";

afterEach(() => vi.unstubAllGlobals());

describe("genre maps", () => {
  it("maps movie genre ids to names", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ genres: [{ id: 28, name: "Action" }, { id: 12, name: "Adventure" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const map = await getMovieGenreMap();
    expect(map.get(28)).toBe("Action");
    expect(map.get(999)).toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toContain("/genre/movie/list");
  });

  it("uses the tv endpoint for tv genres", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ genres: [{ id: 18, name: "Drama" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    expect((await getTvGenreMap()).get(18)).toBe("Drama");
    expect(fetchMock.mock.calls[0][0]).toContain("/genre/tv/list");
  });
});
```

- [x] **Step 4: Implement `genres.ts`**

```ts
import { cache } from "react";
import { tmdbFetch } from "./client";
import type { RawGenreList } from "./types.raw";

export type GenreMap = ReadonlyMap<number, string>;

function toMap(list: RawGenreList): GenreMap {
  return new Map(list.genres.map((g) => [g.id, g.name]));
}

// React cache() dedupes within a request; fetch's data cache (24h revalidate in
// tmdbFetch) dedupes across requests. unstable_cache is not used because Next 16
// steers away from it and fetch caching already gives the same behavior here.
export const getMovieGenreMap = cache(async (): Promise<GenreMap> =>
  toMap(await tmdbFetch<RawGenreList>("/genre/movie/list")),
);

export const getTvGenreMap = cache(async (): Promise<GenreMap> =>
  toMap(await tmdbFetch<RawGenreList>("/genre/tv/list")),
);

/** Resolve genre ids to names, dropping unknown ids, capped at `limit`. */
export function genreNames(ids: number[], map: GenreMap, limit = 3): string[] {
  return ids.map((id) => map.get(id)).filter((n): n is string => Boolean(n)).slice(0, limit);
}
```

- [x] **Step 5: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`
Expected: all pass. (`react` `cache` works outside a request in tests: it simply calls through.)

```bash
git add src/lib/types src/lib/tmdb/types.raw.ts src/lib/tmdb/genres.ts src/lib/tmdb/genres.test.ts
git commit -m "feat(tmdb): domain types, raw TMDB types and cached genre maps"
```

---

### Task 4: `lib/tmdb/movies.ts` with recorded fixtures

**Files:**
- Create: `src/lib/tmdb/__fixtures__/movie-popular.json`, `movie-details-969681.json`, `movie-videos-969681.json`, `genres-movie.json`, `src/lib/tmdb/movies.ts`, `src/lib/tmdb/movies.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const MOVIE_LISTS = { trending: "/trending/movie/day", popular: "/movie/popular", top_rated: "/movie/top_rated", upcoming: "/movie/upcoming", now_playing: "/movie/now_playing" } as const;
  export type MovieListKind = keyof typeof MOVIE_LISTS;
  export function isMovieListKind(v: string): v is MovieListKind
  export function mapMovieSummary(raw: RawMovieSummary, genres: GenreMap): MovieSummary
  export function mapMovieDetails(raw: RawMovieDetails): MovieDetails
  export function mapVideo(raw: RawVideo): Video
  export async function getMovies(kind: MovieListKind, page?: number): Promise<Paginated<MovieSummary>>
  export async function getMovieDetails(id: string | number): Promise<MovieDetails>
  export async function getMovieVideos(id: string | number): Promise<Video[]>
  export async function getSimilarMovies(id: string | number, page?: number): Promise<Paginated<MovieSummary>>
  ```

- [x] **Step 1: Record fixtures from the real API (once)**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__; mkdir -p $F
curl -s "$TMBD_BASE_URL/genre/movie/list?api_key=$TMDB_API_KEY&language=en-US" > $F/genres-movie.json
curl -s "$TMBD_BASE_URL/movie/popular?api_key=$TMDB_API_KEY&language=en-US&page=1" > $F/movie-popular.json
curl -s "$TMBD_BASE_URL/movie/969681?api_key=$TMDB_API_KEY&language=en-US" > $F/movie-details-969681.json
curl -s "$TMBD_BASE_URL/movie/969681/videos?api_key=$TMDB_API_KEY&language=en-US" > $F/movie-videos-969681.json
grep -l "api_key\|$TMDB_API_KEY" $F/* && echo "LEAK" || echo "fixtures clean"
```
Expected: four JSON files, "fixtures clean". If `movie/969681` returns `success:false`, pick the first id from `movie-popular.json` instead and rename the files accordingly.

- [x] **Step 2: Write failing mapper tests**

`src/lib/tmdb/movies.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import popular from "./__fixtures__/movie-popular.json";
import details from "./__fixtures__/movie-details-969681.json";
import videos from "./__fixtures__/movie-videos-969681.json";
import genresFixture from "./__fixtures__/genres-movie.json";
import {
  getMovieDetails, getMovies, isMovieListKind, mapMovieDetails, mapMovieSummary, mapVideo, MOVIE_LISTS,
} from "@/lib/tmdb/movies";
import type { RawMovieDetails, RawMovieSummary, RawPaginated, RawVideoList } from "@/lib/tmdb/types.raw";

const genreMap = new Map<number, string>(genresFixture.genres.map((g) => [g.id, g.name]));
const rawList = popular as RawPaginated<RawMovieSummary>;
const rawDetails = details as RawMovieDetails;

afterEach(() => vi.unstubAllGlobals());

describe("mapMovieSummary", () => {
  it("maps snake_case fields and resolves at most 3 genre names", () => {
    const raw = rawList.results[0];
    const movie = mapMovieSummary(raw, genreMap);
    expect(movie).toMatchObject({
      mediaType: "movie",
      id: raw.id,
      title: raw.title,
      overview: raw.overview,
      posterPath: raw.poster_path,
      backdropPath: raw.backdrop_path,
      releaseDate: raw.release_date ?? "",
      rating: raw.vote_average,
    });
    expect(movie.genres.length).toBeLessThanOrEqual(3);
    expect(movie.genres.every((g) => typeof g === "string")).toBe(true);
  });

  it("drops unknown genre ids instead of producing undefined", () => {
    const raw = { ...rawList.results[0], genre_ids: [999, 28] };
    expect(mapMovieSummary(raw, genreMap).genres).toEqual([genreMap.get(28)]);
  });
});

describe("mapMovieDetails", () => {
  it("maps details including companies, runtime and genre names", () => {
    const movie = mapMovieDetails(rawDetails);
    expect(movie.mediaType).toBe("movie");
    expect(movie.originalTitle).toBe(rawDetails.original_title);
    expect(movie.genres).toEqual(rawDetails.genres.map((g) => g.name));
    expect(movie.productionCompanies[0]).toEqual({
      id: rawDetails.production_companies[0].id,
      name: rawDetails.production_companies[0].name,
      originCountry: rawDetails.production_companies[0].origin_country,
      logoPath: rawDetails.production_companies[0].logo_path,
    });
    expect(movie.runtime).toBe(rawDetails.runtime);
  });
});

describe("mapVideo", () => {
  it("camelCases published_at", () => {
    const raw = (videos as RawVideoList).results[0];
    expect(mapVideo(raw)).toEqual({
      id: raw.id, key: raw.key, name: raw.name, site: raw.site, type: raw.type,
      official: raw.official, publishedAt: raw.published_at,
    });
  });
});

describe("list kinds", () => {
  it("guards list kinds", () => {
    expect(isMovieListKind("popular")).toBe(true);
    expect(isMovieListKind("nope")).toBe(false);
    expect(MOVIE_LISTS.trending).toBe("/trending/movie/day");
  });
});

describe("getters", () => {
  function stubSequence(bodies: unknown[]) {
    const fn = vi.fn();
    for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
    vi.stubGlobal("fetch", fn);
    return fn;
  }

  it("getMovies fetches genres and the list and returns a Paginated page", async () => {
    const fetchMock = stubSequence([genresFixture, rawList]);
    const page = await getMovies("popular", 2);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/movie/popular") && String(c[0]).includes("page=2"))).toBe(true);
    expect(page.items).toHaveLength(rawList.results.length);
    expect(page.totalPages).toBe(rawList.total_pages);
    expect(page.page).toBe(rawList.page);
  });

  it("getMovieDetails maps the details response", async () => {
    stubSequence([rawDetails]);
    expect((await getMovieDetails(969681)).id).toBe(rawDetails.id);
  });
});
```

`tsconfig.json` already has `resolveJsonModule`? If tsc complains about JSON imports, add `"resolveJsonModule": true` to `compilerOptions`.

- [x] **Step 3: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/movies.test.ts`
Expected: FAIL, module not found.

- [x] **Step 4: Implement `movies.ts`**

```ts
import { tmdbFetch } from "./client";
import { genreNames, getMovieGenreMap, type GenreMap } from "./genres";
import type {
  RawMovieDetails, RawMovieSummary, RawPaginated, RawVideo, RawVideoList,
} from "./types.raw";
import type { MovieDetails, MovieSummary, Paginated, Video } from "@/lib/types";

export const MOVIE_LISTS = {
  trending: "/trending/movie/day",
  popular: "/movie/popular",
  top_rated: "/movie/top_rated",
  upcoming: "/movie/upcoming",
  now_playing: "/movie/now_playing",
} as const;

export type MovieListKind = keyof typeof MOVIE_LISTS;

export function isMovieListKind(value: string): value is MovieListKind {
  return Object.prototype.hasOwnProperty.call(MOVIE_LISTS, value);
}

export function mapMovieSummary(raw: RawMovieSummary, genres: GenreMap): MovieSummary {
  return {
    mediaType: "movie",
    id: raw.id,
    title: raw.title,
    overview: raw.overview,
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.release_date ?? "",
    rating: raw.vote_average,
    genres: genreNames(raw.genre_ids, genres),
  };
}

export function mapMovieDetails(raw: RawMovieDetails): MovieDetails {
  return {
    mediaType: "movie",
    id: raw.id,
    title: raw.title,
    overview: raw.overview,
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.release_date ?? "",
    rating: raw.vote_average,
    genres: raw.genres.map((g) => g.name),
    originalTitle: raw.original_title,
    homepage: raw.homepage,
    productionCompanies: raw.production_companies.map((c) => ({
      id: c.id, name: c.name, originCountry: c.origin_country, logoPath: c.logo_path,
    })),
    runtime: raw.runtime,
    tagline: raw.tagline,
  };
}

export function mapVideo(raw: RawVideo): Video {
  return {
    id: raw.id, key: raw.key, name: raw.name, site: raw.site, type: raw.type,
    official: raw.official, publishedAt: raw.published_at,
  };
}

function toPage(raw: RawPaginated<RawMovieSummary>, genres: GenreMap): Paginated<MovieSummary> {
  return {
    items: raw.results.map((r) => mapMovieSummary(r, genres)),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

export async function getMovies(kind: MovieListKind, page = 1): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>(MOVIE_LISTS[kind], { page }),
  ]);
  return toPage(raw, genres);
}

export async function getMovieDetails(id: string | number): Promise<MovieDetails> {
  return mapMovieDetails(await tmdbFetch<RawMovieDetails>(`/movie/${id}`));
}

export async function getMovieVideos(id: string | number): Promise<Video[]> {
  const raw = await tmdbFetch<RawVideoList>(`/movie/${id}/videos`);
  return raw.results.map(mapVideo);
}

export async function getSimilarMovies(id: string | number, page = 1): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>(`/movie/${id}/similar`, { page }),
  ]);
  return toPage(raw, genres);
}
```

- [x] **Step 5: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/lib/tmdb/movies.ts src/lib/tmdb/movies.test.ts src/lib/tmdb/__fixtures__
git commit -m "feat(tmdb): movies module with pure mappers tested against recorded fixtures"
```

---

### Task 5: `lib/tmdb/series.ts` with recorded fixtures

**Files:**
- Create: `src/lib/tmdb/__fixtures__/tv-popular.json`, `tv-details-51025.json`, `tv-videos-51025.json`, `genres-tv.json`, `src/lib/tmdb/series.ts`, `src/lib/tmdb/series.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const TV_LISTS = { trending: "/trending/tv/day", popular: "/tv/popular", top_rated: "/tv/top_rated", on_the_air: "/tv/on_the_air", airing_today: "/tv/airing_today" } as const;
  export type TvListKind = keyof typeof TV_LISTS;
  export function isTvListKind(v: string): v is TvListKind
  export function mapTvShowSummary(raw: RawTvSummary, genres: GenreMap): TvShowSummary
  export function mapTvShowDetails(raw: RawTvDetails): TvShowDetails
  export async function getTvShows(kind: TvListKind, page?: number): Promise<Paginated<TvShowSummary>>
  export async function getTvShowDetails(id: string | number): Promise<TvShowDetails>
  export async function getTvShowVideos(id: string | number): Promise<Video[]>
  export async function getSimilarTvShows(id: string | number, page?: number): Promise<Paginated<TvShowSummary>>
  ```

- [x] **Step 1: Record fixtures**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/genre/tv/list?api_key=$TMDB_API_KEY&language=en-US" > $F/genres-tv.json
curl -s "$TMBD_BASE_URL/tv/popular?api_key=$TMDB_API_KEY&language=en-US&page=1" > $F/tv-popular.json
curl -s "$TMBD_BASE_URL/tv/51025?api_key=$TMDB_API_KEY&language=en-US" > $F/tv-details-51025.json
curl -s "$TMBD_BASE_URL/tv/51025/videos?api_key=$TMDB_API_KEY&language=en-US" > $F/tv-videos-51025.json
grep -l "$TMDB_API_KEY" $F/* && echo "LEAK" || echo "fixtures clean"
```

- [x] **Step 2: Write failing tests**

`src/lib/tmdb/series.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import popular from "./__fixtures__/tv-popular.json";
import details from "./__fixtures__/tv-details-51025.json";
import genresFixture from "./__fixtures__/genres-tv.json";
import {
  getTvShowDetails, getTvShows, isTvListKind, mapTvShowDetails, mapTvShowSummary, TV_LISTS,
} from "@/lib/tmdb/series";
import type { RawPaginated, RawTvDetails, RawTvSummary } from "@/lib/tmdb/types.raw";

const genreMap = new Map<number, string>(genresFixture.genres.map((g) => [g.id, g.name]));
const rawList = popular as RawPaginated<RawTvSummary>;
const rawDetails = details as RawTvDetails;

afterEach(() => vi.unstubAllGlobals());

describe("mapTvShowSummary", () => {
  it("uses name and first_air_date as title and releaseDate", () => {
    const raw = rawList.results[0];
    const show = mapTvShowSummary(raw, genreMap);
    expect(show).toMatchObject({
      mediaType: "tv", id: raw.id, title: raw.name, releaseDate: raw.first_air_date ?? "",
      rating: raw.vote_average, posterPath: raw.poster_path, backdropPath: raw.backdrop_path,
    });
    expect(show.genres.length).toBeLessThanOrEqual(3);
  });
});

describe("mapTvShowDetails", () => {
  it("maps name, original_name and seasons", () => {
    const show = mapTvShowDetails(rawDetails);
    expect(show.title).toBe(rawDetails.name);
    expect(show.originalTitle).toBe(rawDetails.original_name);
    expect(show.numberOfSeasons).toBe(rawDetails.number_of_seasons);
    expect(show.numberOfEpisodes).toBe(rawDetails.number_of_episodes);
    expect(show.seasons[0]).toEqual({
      id: rawDetails.seasons[0].id,
      name: rawDetails.seasons[0].name,
      overview: rawDetails.seasons[0].overview,
      seasonNumber: rawDetails.seasons[0].season_number,
      episodeCount: rawDetails.seasons[0].episode_count,
      airDate: rawDetails.seasons[0].air_date,
      posterPath: rawDetails.seasons[0].poster_path,
    });
  });
});

describe("list kinds and getters", () => {
  it("guards list kinds", () => {
    expect(isTvListKind("airing_today")).toBe(true);
    expect(isTvListKind("airing_today_series")).toBe(false);
    expect(TV_LISTS.on_the_air).toBe("/tv/on_the_air");
  });

  it("getTvShows returns a Paginated page", async () => {
    const fn = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => genresFixture })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => rawList });
    vi.stubGlobal("fetch", fn);
    const page = await getTvShows("popular");
    expect(page.items[0].mediaType).toBe("tv");
    expect(page.totalPages).toBe(rawList.total_pages);
  });

  it("getTvShowDetails maps the response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawDetails }));
    expect((await getTvShowDetails(51025)).title).toBe(rawDetails.name);
  });
});
```

- [x] **Step 3: Implement `series.ts`**

```ts
import { tmdbFetch } from "./client";
import { genreNames, getTvGenreMap, type GenreMap } from "./genres";
import { mapVideo } from "./movies";
import type { RawPaginated, RawTvDetails, RawTvSummary, RawVideoList } from "./types.raw";
import type { Paginated, TvShowDetails, TvShowSummary, Video } from "@/lib/types";

export const TV_LISTS = {
  trending: "/trending/tv/day",
  popular: "/tv/popular",
  top_rated: "/tv/top_rated",
  on_the_air: "/tv/on_the_air",
  airing_today: "/tv/airing_today",
} as const;

export type TvListKind = keyof typeof TV_LISTS;

export function isTvListKind(value: string): value is TvListKind {
  return Object.prototype.hasOwnProperty.call(TV_LISTS, value);
}

export function mapTvShowSummary(raw: RawTvSummary, genres: GenreMap): TvShowSummary {
  return {
    mediaType: "tv",
    id: raw.id,
    title: raw.name,
    overview: raw.overview,
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.first_air_date ?? "",
    rating: raw.vote_average,
    genres: genreNames(raw.genre_ids, genres),
  };
}

export function mapTvShowDetails(raw: RawTvDetails): TvShowDetails {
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
  };
}

function toPage(raw: RawPaginated<RawTvSummary>, genres: GenreMap): Paginated<TvShowSummary> {
  return {
    items: raw.results.map((r) => mapTvShowSummary(r, genres)),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

export async function getTvShows(kind: TvListKind, page = 1): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>(TV_LISTS[kind], { page }),
  ]);
  return toPage(raw, genres);
}

export async function getTvShowDetails(id: string | number): Promise<TvShowDetails> {
  return mapTvShowDetails(await tmdbFetch<RawTvDetails>(`/tv/${id}`));
}

export async function getTvShowVideos(id: string | number): Promise<Video[]> {
  const raw = await tmdbFetch<RawVideoList>(`/tv/${id}/videos`);
  return raw.results.map(mapVideo);
}

export async function getSimilarTvShows(id: string | number, page = 1): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>(`/tv/${id}/similar`, { page }),
  ]);
  return toPage(raw, genres);
}
```

- [x] **Step 4: Run tests, lint, tsc; commit**

```bash
git add src/lib/tmdb/series.ts src/lib/tmdb/series.test.ts src/lib/tmdb/__fixtures__
git commit -m "feat(tmdb): series module with pure mappers tested against recorded fixtures"
```

---

### Task 6: Shared media UI on the new types

**Files:**
- Create: `src/features/media/MediaGrid.tsx`, `src/features/media/MediaCard.test.tsx`
- Modify: `src/features/media/MediaCard.tsx`, `src/components/Billboard.tsx`, `src/components/Swiper.tsx`, `src/components/Slider.tsx`
- Delete: `src/features/media/MediaUiList.tsx` (after Task 8 rewires pages; in this task keep it as a re-export so the build stays green)

**Interfaces:**
- Consumes: `MediaSummary`, `Paginated`, `backdropUrl` from Task 2/3.
- Produces:
  ```tsx
  <MediaCard media={MediaSummary} />                      // href from media.mediaType
  <MediaGrid title href? fetchItems={() => Promise<Paginated<MediaSummary>>} displayCount? showPagination? />
  <Billboard media={MediaSummary} className? />           // href from media.mediaType
  <Slider fetchItems={() => Promise<Paginated<MediaSummary>>} />
  ```

- [x] **Step 1: Write the failing card test**

`src/features/media/MediaCard.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MediaCard from "@/features/media/MediaCard";
import type { MediaSummary } from "@/lib/types";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const base: MediaSummary = {
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/back.jpg", releaseDate: "2024-05-01", rating: 7.456, genres: ["Action", "Drama"],
};

describe("MediaCard", () => {
  it("renders title, year, one-decimal rating, genres and the w500 backdrop", () => {
    render(<MediaCard media={base} />);
    expect(screen.getByText("Test Movie")).toBeInTheDocument();
    expect(screen.getByText("2024")).toBeInTheDocument();
    expect(screen.getByText("7.5")).toBeInTheDocument();
    expect(screen.getByText("Action")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://image.tmdb.org/t/p/w500/back.jpg");
  });

  it("navigates to the movie route for movies", () => {
    render(<MediaCard media={base} />);
    fireEvent.click(screen.getByText("Test Movie"));
    expect(push).toHaveBeenCalledWith("/movies/42");
  });

  it("navigates to the series route for tv", () => {
    render(<MediaCard media={{ ...base, mediaType: "tv", id: 7 }} />);
    fireEvent.click(screen.getByText("Test Movie"));
    expect(push).toHaveBeenCalledWith("/series/7");
  });
});
```

- [x] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/media`
Expected: FAIL (prop `type` required / href wrong).

- [x] **Step 3: Rewrite `MediaCard.tsx`**

Keep every className exactly as today. Only the props, the href and the image URL change:

```tsx
"use client";
import React from "react";
import { Card } from "@heroui/react";
import Image from "next/image";
import { FaStar } from "react-icons/fa6";
import { useRouter } from "next/navigation";
import { paths } from "@/app/paths";
import { backdropUrl } from "@/lib/tmdb/images";
import type { MediaSummary } from "@/lib/types";

export function mediaHref(media: Pick<MediaSummary, "mediaType" | "id">) {
  return media.mediaType === "movie"
    ? paths.movieDetails(media.id)
    : paths.seriesDetails(media.id);
}

function MediaCard({ media }: { media: MediaSummary }) {
  const router = useRouter();

  return (
    <div onClick={() => router.push(mediaHref(media))}>
      <Card
        key={`${media.title}`}
        className=" group h-[300px]  cursor-pointer gap-0 overflow-hidden rounded-[14px] p-0 text-foreground shadow-nextui-md"
      >
        <div className="w-full h-full relative">
          <Image
            fill
            alt={media.title}
            className="z-0 w-full h-full object-cover transition group-hover:scale-110 group-hover:brightness-90 brightness-50"
            src={backdropUrl(media.backdropPath, "w500") ?? ""}
          />
        </div>

        <Card.Footer className="absolute bg-black/40 bottom-0 z-10 h-auto w-full overflow-hidden rounded-b-[14px] border-[#27272a] p-3 subpixel-antialiased backdrop-blur-sm backdrop-saturate-150">
          <div className="flex flex-col w-full">
            <div className="flex shrink  flex-row items-center gap-1">
              <h4 className="text-white/90 basis-10/12 truncate inline-block font-medium text-lg">
                {media.title}
              </h4>
              <span className="text-xs text-white/60 basis-2/12 cursor-pointer hover:text-white/90 transition-colors">
                {media.releaseDate.slice(0, 4)}
              </span>
            </div>
            <div className="flex grow gap-2 items-center">
              <div className="flex flex-row items-center justify-center gap-1">
                <FaStar className="text-yellow-500" size="14" />
                <p className="text-xs text-white/60 border-r pr-1 border-white/60">
                  {media.rating.toFixed(1)}
                </p>
                {media.genres.map((genre, index) => (
                  <span
                    key={`${genre}-${index}`}
                    className="text-xs text-white/60 cursor-pointer hover:text-white/90 transition-colors"
                  >{`${genre}`}</span>
                ))}
              </div>
            </div>
          </div>
        </Card.Footer>
      </Card>
    </div>
  );
}

export default MediaCard;
```

Note on `src={... ?? ""}`: today a null backdrop produces `.../w500null`, which 404s. An empty `src` on `next/image` throws in dev, so guard instead: render the `<Image>` only when `backdropUrl(...)` is non-null, wrapping it as `{src && <Image ... src={src} />}`. The pixel harness pages all have backdrops, so this does not change baselines.

- [x] **Step 4: Create `MediaGrid.tsx`** (markup identical to `MediaUiList`)

```tsx
import React from "react";
import MediaCard from "@/features/media/MediaCard";
import Link from "@/components/Link";
import Pagination from "@/components/Pagination";
import Heading from "@/components/Heading";
import type { MediaSummary, Paginated } from "@/lib/types";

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

  return (
    <div className="flex gap-4 flex-col">
      <div className="flex justify-between items-center">
        <Heading as="h2">{title}</Heading>
        {href && (
          <Link href={href} underline={"hover"}>
            See All
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 ">
        {items.slice(0, displayCount).map((media, index) => (
          <MediaCard media={media} key={`${media.title}-${index}`} />
        ))}
      </div>

      {showPagination && <Pagination total={totalPages} />}
    </div>
  );
}

export default MediaGrid;
```

Note: the old `showTitle` prop was accepted and ignored; it is dropped.

- [x] **Step 5: Update `Billboard.tsx`, `Swiper.tsx`, `Slider.tsx`**

`Billboard.tsx`: change the import and prop type to `import type { MediaSummary } from "@/lib/types"; interface BillboardProps { media: MediaSummary; className?: string }`, replace `router.push(paths.movieDetails(`${media.id}`))` with `router.push(mediaHref(media))` (import `mediaHref` from `@/features/media/MediaCard`), and replace the image `src` with `backdropUrl(media.backdropPath) ?? ""` guarded the same way as the card. Everything else unchanged.

`Swiper.tsx`: `import type { MediaSummary } from "@/lib/types"; function Swiper({ medias }: { medias: MediaSummary[] })`. Unchanged otherwise.

`Slider.tsx`:
```tsx
import Swiper from "@/components/Swiper";
import type { MediaSummary, Paginated } from "@/lib/types";

interface SliderProps {
  fetchItems: () => Promise<Paginated<MediaSummary>>;
}

async function Slider({ fetchItems }: SliderProps) {
  const { items } = await fetchItems();
  return <Swiper medias={items} />;
}

export default Slider;
```

`MediaUiList.tsx`: replace its body with a transitional adapter so the untouched pages still compile until Task 8:
```tsx
import MediaGrid from "@/features/media/MediaGrid";
import type { MediaList } from "@/lib/types";

interface Props {
  title: string; href?: string; fetchMedias: () => Promise<MediaList>;
  displayCount?: number; showPagination?: boolean; showTitle?: boolean; mediaType: "movie" | "series";
}

export default function MediasUiList({ fetchMedias, mediaType, showTitle: _ignored, ...rest }: Props) {
  const fetchItems = async () => {
    const { medias, totalPages } = await fetchMedias();
    return {
      items: medias.map((m) => ({ ...m, mediaType: mediaType === "movie" ? ("movie" as const) : ("tv" as const) })),
      page: 1, totalPages, totalResults: medias.length,
    };
  };
  return <MediaGrid fetchItems={fetchItems} {...rest} />;
}
```
The old `apiMovies`/`apiSeries` mappers do not set `mediaType`, which is why the adapter adds it. `Slider` in `src/app/page.tsx` still passes `fetchMedias`; rename that one prop to `fetchItems` with the same adapter inline, or leave `Slider` accepting both until Task 8. Simplest: in this task change `page.tsx` only on the `Slider` line to `fetchItems={async () => { const { medias, totalPages } = await getMovies(moviesEndpoints.trending); return { items: medias.map((m) => ({ ...m, mediaType: "movie" as const })), page: 1, totalPages, totalResults: medias.length }; }}`.

- [x] **Step 6: Run tests, lint, tsc, build; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit && npm run build`
Expected: green. (Build must pass because the pages still use the adapter.)

```bash
git add src/features/media src/components/Billboard.tsx src/components/Swiper.tsx src/components/Slider.tsx src/app/page.tsx
git commit -m "refactor(media): MediaCard/MediaGrid/Billboard on MediaSummary with mediaType-driven hrefs"
```

---

### Task 7: `features/common` videos and the two details views

**Files:**
- Create: `src/features/common/VideoGrid.tsx`, `src/features/common/VideoItem.tsx` (moved), `src/features/common/VideoGrid.test.tsx`, `src/features/movies/MovieDetailsView.tsx`, `src/features/series/SeriesDetailsView.tsx`
- Delete: `src/features/mediaDetails/VideosList.tsx`, `src/features/mediaDetails/VideoItem.tsx` (in Task 8, after pages stop importing them)

**Interfaces:**
- Consumes: `getMovieDetails`, `getMovieVideos`, `getSimilarMovies` (Task 4); `getTvShowDetails`, `getTvShowVideos`, `getSimilarTvShows` (Task 5); `MediaGrid`, `Billboard` (Task 6).
- Produces:
  ```tsx
  <VideoGrid videos={Video[]} />
  <MovieDetailsView id={string} />      // async server component
  <SeriesDetailsView id={string} />     // async server component
  ```

- [x] **Step 1: Write the failing VideoGrid test**

`src/features/common/VideoGrid.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import VideoGrid from "@/features/common/VideoGrid";
import type { Video } from "@/lib/types";

vi.mock("@/features/common/VideoItem", () => ({
  default: ({ video }: { video: { name: string } }) => <div data-testid="video">{video.name}</div>,
}));

const video = (over: Partial<Video>): Video => ({
  id: "1", key: "k", name: "Trailer 1", site: "YouTube", type: "Trailer", official: true, publishedAt: "", ...over,
});

describe("VideoGrid", () => {
  it("shows the empty message when there are no videos", () => {
    render(<VideoGrid videos={[]} />);
    expect(screen.getByText(/No trailers available/)).toBeInTheDocument();
  });

  it("renders only YouTube trailers and teasers", () => {
    render(
      <VideoGrid
        videos={[
          video({ id: "1", name: "Trailer 1" }),
          video({ id: "2", name: "Teaser 2", type: "Teaser" }),
          video({ id: "3", name: "Clip 3", type: "Clip" }),
          video({ id: "4", name: "Vimeo 4", site: "Vimeo" }),
        ]}
      />,
    );
    expect(screen.getAllByTestId("video").map((n) => n.textContent)).toEqual(["Trailer 1", "Teaser 2"]);
  });
});
```

- [x] **Step 2: Create `VideoGrid.tsx`** (markup identical to `VideosList`, minus fetching)

```tsx
import React from "react";
import VideoItem from "@/features/common/VideoItem";
import Heading from "@/components/Heading";
import type { Video } from "@/lib/types";

const isPlayable = (v: Video) =>
  v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser");

function VideoGrid({ videos }: { videos: Video[] }) {
  return (
    <div className="text-white w-full flex flex-col gap-4">
      <Heading as="h2">Trailers</Heading>

      {videos.length === 0 ? (
        <p> No trailers available </p>
      ) : (
        <div className=" grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 gap-4  w-full ">
          {videos.filter(isPlayable).map((video, index) => (
            <VideoItem video={video} key={`${video.name}-${index}`} />
          ))}
        </div>
      )}
    </div>
  );
}

export default VideoGrid;
```

Behavior note: the old code rendered `false` for filtered items inside the grid, which React ignores, so output is identical.

- [x] **Step 3: Move `VideoItem.tsx`**

```bash
git mv src/features/mediaDetails/VideoItem.tsx src/features/common/VideoItem.tsx
```
No content change (it only needs `{ key, name }`).

- [x] **Step 4: Create the two views**

`src/features/movies/MovieDetailsView.tsx`:
```tsx
import React, { Suspense } from "react";
import Billboard from "@/components/Billboard";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import VideoGrid from "@/features/common/VideoGrid";
import { getMovieDetails, getMovieVideos, getSimilarMovies } from "@/lib/tmdb/movies";

async function MovieVideos({ id }: { id: string }) {
  return <VideoGrid videos={await getMovieVideos(id)} />;
}

async function MovieDetailsView({ id }: { id: string }) {
  const movie = await getMovieDetails(id);

  return (
    <div className="flex flex-col gap-8 ">
      <Billboard media={movie} className="h-[80dvh] " />

      <Container className="flex flex-col gap-4 lg:gap-12">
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

`src/features/series/SeriesDetailsView.tsx`:
```tsx
import React, { Suspense } from "react";
import Billboard from "@/components/Billboard";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import VideoGrid from "@/features/common/VideoGrid";
import { getSimilarTvShows, getTvShowDetails, getTvShowVideos } from "@/lib/tmdb/series";

async function SeriesVideos({ id }: { id: string }) {
  return <VideoGrid videos={await getTvShowVideos(id)} />;
}

async function SeriesDetailsView({ id }: { id: string }) {
  const show = await getTvShowDetails(id);

  return (
    <div className="flex flex-col gap-8 ">
      <Billboard media={show} className="h-[80dvh] " />

      <Container className="flex flex-col gap-4 lg:gap-12 ">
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

- [x] **Step 5: Point `mediaDetails/VideosList.tsx` at the moved item** so the untouched pages still build: change its import to `import VideoItem from "@/features/common/VideoItem";`.

- [x] **Step 6: Run tests, lint, tsc, build; commit**

```bash
git add src/features/common src/features/movies src/features/series src/features/mediaDetails
git commit -m "feat(features): VideoGrid in common, MovieDetailsView and SeriesDetailsView"
```

---

### Task 8: Rewire pages, delete the old query layer

**Files:**
- Modify: `src/app/page.tsx`, `src/app/movies/page.tsx`, `src/app/series/page.tsx`, `src/app/movies/[id]/page.tsx`, `src/app/series/[id]/page.tsx`, `src/lib/types/index.ts`
- Delete: `src/lib/queries/apiMovies.ts`, `apiSeries.ts`, `apiEndPoints.ts`, `fetchClient.ts`, `src/features/media/MediaUiList.tsx`, `src/features/mediaDetails/` (whole folder), `src/utils/functions.ts` (empty file)

**Interfaces:**
- Consumes everything from Tasks 4 to 7.

- [x] **Step 1: `src/app/page.tsx`**

```tsx
import Container from "@/components/Container";
import { paths } from "@/app/paths";
import ListSkeleton from "@/components/ListSkeleton";
import { Suspense } from "react";
import MediaGrid from "@/features/media/MediaGrid";
import Slider from "@/components/Slider";
import { getMovies, type MovieListKind } from "@/lib/tmdb/movies";
import { getTvShows, type TvListKind } from "@/lib/tmdb/series";

export const dynamic = "force-dynamic";

const movieRows: { title: string; kind: MovieListKind }[] = [
  { title: "Now Playing Movies", kind: "now_playing" },
  { title: "Upcoming Movies", kind: "upcoming" },
];

const seriesRows: { title: string; kind: TvListKind }[] = [
  { title: "On The Air Series", kind: "on_the_air" },
  { title: "Popular Series", kind: "popular" },
  { title: "Airing Today Series", kind: "airing_today" },
];

export default async function HomePage() {
  return (
    <>
      <Slider fetchItems={() => getMovies("trending")} />

      <Container className="flex flex-col gap-12">
        {movieRows.map((row) => (
          <Suspense key={row.kind} fallback={<ListSkeleton />}>
            <MediaGrid
              title={row.title}
              href={paths.movies(row.kind)}
              fetchItems={() => getMovies(row.kind)}
            />
          </Suspense>
        ))}

        {seriesRows.map((row) => (
          <Suspense key={row.kind} fallback={<ListSkeleton />}>
            <MediaGrid
              title={row.title}
              href={paths.series(row.kind)}
              fetchItems={() => getTvShows(row.kind)}
            />
          </Suspense>
        ))}
      </Container>
    </>
  );
}
```
This fixes the "Airing Today Series" link, which pointed at `?list=airing_today_series` (a 404).

- [x] **Step 2: `src/app/movies/page.tsx`**

```tsx
import { notFound } from "next/navigation";
import { Suspense } from "react";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { getMovies, isMovieListKind } from "@/lib/tmdb/movies";

export function listTitle(kind: string) {
  const words = kind.split("_").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

async function MoviesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; list?: string }>;
}) {
  const { page: pageParam, list } = await searchParams;
  const page = pageParam ? parseInt(pageParam) : 1;

  if (!list || !isMovieListKind(list)) notFound();

  return (
    <Container className="flex flex-col gap-12">
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={listTitle(list)}
          fetchItems={() => getMovies(list, page)}
          displayCount={21}
          showPagination={true}
        />
      </Suspense>
    </Container>
  );
}

export default MoviesPage;
```
Move `listTitle` into `src/lib/utils.ts` (next to `cn`) instead of exporting it from a page file (Next disallows extra page exports): `export function listTitle(kind: string) { ... }` and import it in both list pages. Add a test in `src/lib/utils.test.ts`: `expect(listTitle("top_rated")).toBe("Top rated")` (this matches the current output exactly, including the lowercase second word).

- [x] **Step 3: `src/app/series/page.tsx`** — same shape with `getTvShows`, `isTvListKind`, and the unused `params` prop removed.

- [x] **Step 4: Detail pages**

`src/app/movies/[id]/page.tsx`:
```tsx
import MovieDetailsView from "@/features/movies/MovieDetailsView";

export default async function MovieDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MovieDetailsView id={id} />;
}
```
`src/app/series/[id]/page.tsx`: same with `SeriesDetailsView`.

Add `notFound()` on TMDB 404 in both views: wrap the details call:
```ts
import { notFound } from "next/navigation";
import { TmdbError } from "@/lib/tmdb/client";
// ...
const movie = await getMovieDetails(id).catch((e) => {
  if (e instanceof TmdbError && e.status === 404) notFound();
  throw e;
});
```

- [x] **Step 5: Delete the old layer and aliases**

```bash
git rm -r src/lib/queries/apiMovies.ts src/lib/queries/apiSeries.ts src/lib/queries/apiEndPoints.ts src/lib/queries/fetchClient.ts src/features/media/MediaUiList.tsx src/features/mediaDetails src/utils/functions.ts
```
In `src/lib/types/index.ts` remove the "Transitional aliases" block entirely, leaving only the three `export *` lines. Run `grep -rn "MediaList\|MediaDetails\|from \"@/lib/queries/api\(Movies\|Series\|EndPoints\)\"\|fetchClient\|mediaDetails" src` and fix every hit (expected: none after the edits above).

- [x] **Step 6: Run tests, lint, tsc, build; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit && npm run build`
Expected: green, route table unchanged (9 routes).

```bash
git add -A src
git commit -m "refactor(app): pages compose lib/tmdb and feature views; remove legacy query layer"
```

---

### Task 9: Full verification pass

**Files:** none new.

- [x] **Step 1: Run the whole suite**

Run: `npm run lint && npx tsc --noEmit && npm test -- --run && npm run build`
Expected: green.

- [x] **Step 2: Manual smoke via curl**

```bash
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
for p in / "/movies?list=popular" "/movies?list=nope" /movies/969681 "/series?list=airing_today" /series/51025 /series/0; do
  printf "%-28s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3100$p")"; done
kill $(lsof -ti:3100)
```
Expected: `200 200 404 200 200 200 404`. `/series/0` must be 404 (TmdbError 404 → notFound), not 500.

- [x] **Step 3: Commit nothing; proceed to Task 10.**

---

### Task 10: Visual harness into the repo and baseline update

**Files:**
- Create: `scripts/visual/shoot.mjs`, `scripts/visual/diff.mjs`, `scripts/visual/behavior.mjs`, `scripts/visual/package.json`, `scripts/visual/README.md`, `scripts/visual/baseline/*.png`, `scripts/visual/baseline/manifest.json`
- Modify: `.gitignore` (add `scripts/visual/node_modules/`, `scripts/visual/out/`), `package.json` (scripts `visual:shoot`, `visual:diff`, `visual:behavior`)

**Interfaces:**
- Produces: `npm run visual:shoot -- <outDir> [baseUrl]`, `npm run visual:diff -- <baselineDir> <candidateDir> <reportDir>`, `npm run visual:behavior -- [baseUrl]`.

- [x] **Step 1: Copy the harness**

Source: `/private/tmp/claude-501/-Users-moshehaby-Projects-Next-JS-watch-wave/0c55ab15-fac4-425b-940f-23e8d85d88a3/scratchpad/harness/{shoot.mjs,diff.mjs,behavior.mjs,spa-nav.mjs,package.json}` and baseline `.../shots/baseline-v2/`. If the scratchpad no longer exists, recreate from the descriptions in the spec section 7: `shoot.mjs` captures 8 pages at 390/768/1440 with animations disabled, Swiper autoplay stopped, lazy images pre-scrolled, and writes `manifest.json` (final URL, title, img/link counts, headings, console errors); `diff.mjs` runs `pixelmatch` (threshold 0.1) and flags > 0.5 % mismatch; `behavior.mjs` runs the 8 interaction checks listed in the Stage 3 commit message of `main`.

```bash
mkdir -p scripts/visual && cp "$SP/harness/"{shoot.mjs,diff.mjs,behavior.mjs,spa-nav.mjs,package.json} scripts/visual/
cp -r "$SP/shots/baseline-v2" scripts/visual/baseline
cd scripts/visual && npm install && cd ../..
```
`scripts/visual/package.json` must list `playwright`, `pixelmatch`, `pngjs` with exact versions. Add root scripts:
```json
"visual:shoot": "node scripts/visual/shoot.mjs",
"visual:diff": "node scripts/visual/diff.mjs",
"visual:behavior": "node scripts/visual/behavior.mjs && node scripts/visual/spa-nav.mjs"
```
`scripts/visual/README.md`: how to start the server on 3100, shoot, diff, behavior, and the rule "re-baseline only for intentional changes, in the same PR, with the reason in the commit message".

- [x] **Step 2: Run against this branch**

```bash
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3100
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
npm run visual:behavior -- http://localhost:3100
kill $(lsof -ti:3100)
cat scripts/visual/out/report/report.md
```
Expected: every shot PASS except `series-51025-*.png` (the billboard now shows the show name; previously empty). Manifest differences: `series-51025` headings may change; `home` link count unchanged (the airing-today href changed text, not count). Behavior 8/8, SPA nav 5/5. Any other FAIL is a regression: open the diff PNG, fix, rerun.

- [x] **Step 3: Re-baseline the intentional change**

```bash
cp scripts/visual/out/candidate/series-51025-*.png scripts/visual/baseline/
node -e '
const fs=require("fs");const b=JSON.parse(fs.readFileSync("scripts/visual/baseline/manifest.json"));const c=JSON.parse(fs.readFileSync("scripts/visual/out/candidate/manifest.json"));
b.pages=b.pages.map(p=>p.slug==="series-51025"?c.pages.find(q=>q.slug===p.slug):p);fs.writeFileSync("scripts/visual/baseline/manifest.json",JSON.stringify(b,null,2));'
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
```
Expected: 24/24 PASS, Manifest differences: None.

- [x] **Step 4: Commit**

```bash
git add scripts/visual package.json .gitignore
git commit -m "test(visual): move Playwright pixel/behavior harness into scripts/visual; re-baseline series detail title fix"
```

---

### Task 11: Docs, verify skill, PR

**Files:**
- Modify: `CLAUDE.md`, `.claude/skills/verify/SKILL.md`

- [x] **Step 1: CLAUDE.md**

- Commands: add `npm test -- --run     # vitest, one-shot` and the three `visual:*` scripts with one line each.
- Layout: replace the `src/features/{auth,media,mediaDetails,profiles}` line with `src/features/{auth,common,media,movies,series,profiles}`; add `src/lib/tmdb/` (client, images, genres, movies, series, raw types stay inside).
- Data flow: replace the `fetcher()` paragraph with: TMDB is fetched only in Server Components via `tmdbFetch()` in `src/lib/tmdb/client.ts` (24h `revalidate`, throws `TmdbError`; views map 404 to `notFound()`). Mappers are pure and unit-tested against `src/lib/tmdb/__fixtures__`. List kinds are `MOVIE_LISTS` / `TV_LISTS`; unknown `?list=` → `notFound()`.
- Env vars: `TMBD_IMAGE_BASE_URL` is now used by `src/lib/tmdb/images.ts`; remove the "unused" note for it (keep the note for `NEXTAUTH_JWT_SECRET`).
- Known quirks: delete the double-`?` entry and the hardcoded image URL sentence. Keep the rest.
- Testing line: "Tests: Vitest for mappers, paths and components; Playwright harness in `scripts/visual/` for pages. Re-baseline only for intentional visual changes."

- [x] **Step 2: `.claude/skills/verify/SKILL.md`**

Replace the description's "there are no tests in this repo" clause with "runs unit tests and the build", and the command block with:
```bash
npm run lint
npx tsc --noEmit
npm test -- --run
npm run build
```

- [x] **Step 3: Commit and open the PR**

```bash
git add CLAUDE.md .claude/skills/verify/SKILL.md
git commit -m "docs: describe lib/tmdb, feature domains and the test setup"
git push -u origin feat/domain-split
gh pr create --base main --title "Domain split foundation: lib/tmdb, movie/series domains, Vitest, visual harness" --body-file - <<'EOF'
## Summary
- New typed TMDB client (`src/lib/tmdb`) with correct URL building; pure mappers unit-tested against recorded fixtures
- Movie and series domains (`MovieSummary`/`MovieDetails`, `TvShowSummary`/`TvShowDetails`), shared `MediaSummary` with `mediaType`
- `features/media` (card, grid), `features/common` (videos), `features/movies`, `features/series`; legacy `lib/queries/api*` and `features/mediaDetails` removed
- Vitest + RTL added; Playwright pixel/behavior harness moved into `scripts/visual`
- Two deliberate fixes: series detail billboard shows the show name; "Airing Today Series" link no longer 404s

## Verification
- lint, tsc, `npm test -- --run`, build: green
- Visual harness 24/24 vs baseline (series detail re-baselined for the title fix), behavior 8/8, client-side nav 5/5

Spec: docs/superpowers/specs/2026-09-11-media-domains-design.md
Plan: docs/superpowers/plans/2026-09-11-domain-split-foundation.md

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01AD6nJZ5jyyKxERyuf8wxNF
EOF
```

---

## Self-review

- Spec coverage (section 3.2 foundation rows): `client.ts` ✔ T2, `images.ts` ✔ T2, `genres.ts` ✔ T3, `movies.ts`/`series.ts` (list, details, videos, similar) ✔ T4/T5, `types.raw.ts` ✔ T3, `__fixtures__` ✔ T4/T5, domain types ✔ T3, `features/media` ✔ T6, `features/common` VideoGrid/VideoItem ✔ T7, `features/movies`/`features/series` views ✔ T7, `paths.ts` new entries ✔ T1, `mediaDetails` dissolved and `lib/queries/api*` removed ✔ T8, Vitest ✔ T1, harness in `scripts/visual` ✔ T10, CLAUDE.md quirks removal ✔ T11. `people.ts`, `search.ts`, `discover.ts`, `credits`, `providers`, `reviews`, `season`, `episode`, `collection` are deliberately left to sub-projects 2 to 6 (spec section 2 table).
- Deviation from spec: genre caching uses React `cache` + fetch data cache instead of `unstable_cache` (T3 explains why).
- Type consistency: `Paginated<T>.items` used by `MediaGrid`, `Slider`, `getMovies`, `getTvShows`, `getSimilar*`; `MediaSummary.mediaType` set by every mapper; `mediaHref` exported from `MediaCard.tsx` and used by `Billboard`; `TmdbError.status` used in views; `listTitle` lives in `src/lib/utils.ts`.
