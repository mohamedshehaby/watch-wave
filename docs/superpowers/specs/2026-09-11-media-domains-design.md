# Watch Wave: Media Domains, People, Episodes, Search, Genres, Favorites

Date: 2026-09-11
Status: approved design, pending implementation plans
Baseline: `main` at c9a0336 (Next 16, React 19, HeroUI v3, Tailwind 4, Prisma 6)

## 1. Goal

Turn Watch Wave from a two-list movie/series browser into a full discovery app:

- Movies and TV series become separate domains in code, types, and UI.
- Actors: cast rows on detail pages and a person page with filmography.
- Series get season pages and episode pages.
- Detail pages gain watch providers and reviews; movies gain runtime and collection.
- Global search across movies, series, and people.
- Browse by genre for movies and series.
- Favorites saved per user in MongoDB, with a favorites page.

Non-goals: light theme, user reviews, ratings by users, watch history, an admin area, replacing NextAuth v4, and any redesign of the existing look. Existing `?list=` list pages and the home page keep their current design.

## 2. Delivery: seven sub-projects, in order

Each sub-project gets its own implementation plan, branch, and PR, and must pass lint, tsc, build, `npm test`, and the Playwright pixel harness before the next starts.

| # | Sub-project | Depends on | Output |
|---|---|---|---|
| 1 | Domain split (foundation) | none | `lib/tmdb`, domain types, `features/movies`, `features/series`, `features/people` (empty shells), `features/common`, Vitest set up |
| 2 | People | 1 | CastRow on both detail pages, `/people/[id]` |
| 3 | Seasons and episodes | 1 | SeasonPicker, `/series/[id]/season/[n]`, `/series/[id]/season/[n]/episode/[e]` |
| 4 | Detail enrichment | 1 | WatchProviders, Reviews, MovieFacts (runtime, budget, collection), genre chips, episode videos |
| 5 | Search | 1 | Navbar SearchBox, `/search` |
| 6 | Genre browse | 1, 4 | `/movies/genre/[id]`, `/series/genre/[id]` |
| 7 | Favorites | 1 | `Favorite` model, server actions, FavoriteButton, `/favorites` |

Sub-projects 2 through 6 are independent of each other and may run in parallel branches once 1 is merged. Favorites is last because it is the only piece that writes to the database and touches every card.

## 3. Architecture

### 3.1 Approach

Domain folders with a thin shared core. Movies and series are about to diverge (seasons and episodes versus runtime and collections), so a generic parameterized media module was rejected. Route groups with colocated components were rejected because the repo convention is `src/features/`.

### 3.2 Folder layout

```
src/lib/tmdb/
  client.ts        typed fetcher: correct URL building (fixes the "?&" bug), api_key, 24h revalidate, TmdbError
  images.ts        posterUrl(path, size), backdropUrl, profileUrl, stillUrl, logoUrl
  movies.ts        list(kind, page), details(id), credits(id), videos(id), similar(id), providers(id), reviews(id), collection(id)
  series.ts        list(kind, page), details(id), credits(id), videos(id), similar(id), providers(id), reviews(id), season(id, n), episode(id, n, e)
  people.ts        details(id), combinedCredits(id)
  search.ts        multi(query, page)
  discover.ts      movies({ genreId, page }), series({ genreId, page })
  genres.ts        movieGenres(), tvGenres()   cached 24h with unstable_cache
  types.raw.ts     raw TMDB response shapes; never imported outside lib/tmdb
  __fixtures__/    recorded TMDB JSON used by unit tests

src/lib/types/
  common.ts        MediaType, Genre, Video, CastMember, WatchProvider, Review, Rating
  movie.ts         MovieSummary, MovieDetails, Collection
  series.ts        TvShowSummary, TvShowDetails, Season, SeasonDetails, Episode, EpisodeDetails
  person.ts        Person, Credit, Filmography
  search.ts        SearchHit (discriminated union over movie, tv, person)

src/features/
  media/           MediaCard, MediaRow, ListSkeleton      shared; card takes mediaType
  movies/          MovieHero, MovieFacts, MovieDetailsView
  series/          SeriesHero, SeasonPicker, SeasonView, EpisodeList, EpisodeCard, EpisodeView
  people/          CastRow, PersonHero, Filmography
  common/          VideoGrid, VideoItem, WatchProviders, Reviews, RatingBadge, GenreChips, Breadcrumbs
  search/          SearchBox, SearchResults, SearchTabs
  favorites/       FavoriteButton, FavoritesGrid
  auth/, profiles/ unchanged

src/lib/actions/
  favorites.ts     toggleFavorite, getFavorites
```

`src/features/mediaDetails` is dissolved into `movies/`, `series/`, and `common/`. `src/lib/queries/apiMovies.ts`, `apiSeries.ts`, `apiEndPoints.ts`, and `fetchClient.ts` are replaced by `lib/tmdb`. `src/lib/queries/apiAuth.ts` stays.

### 3.3 Rules

- Nothing outside `lib/tmdb` sees a raw TMDB shape. Every module exports domain types only.
- Every internal href is built by `src/app/paths.ts`. New entries: `person(id)`, `season(seriesId, n)`, `episode(seriesId, n, e)`, `search(q, page?)`, `movieGenre(id, page?)`, `seriesGenre(id, page?)`, `favorites()`.
- `MediaCard` props: `{ mediaType: "movie" | "tv", id, title, posterPath, rating, releaseDate, genres }`. It builds its own href from `mediaType`.
- Image URLs come only from `lib/tmdb/images.ts`, which reads `TMBD_IMAGE_BASE_URL` (the env name keeps its existing spelling). The hardcoded `image.tmdb.org` strings in `MediaCard` and `Billboard` are removed.
- Component naming: `*Hero` for the top banner, `*View` for a page-level composition, `*Row` for a horizontal scroller, `*List` for a vertical list, `*Grid` for a paginated grid.

## 4. Routes and data flow

All pages are Server Components. ISR revalidate 24 hours unless marked dynamic. Required calls fail the page; optional calls fail only their own section (render nothing, log a warning).

| Route | Renders | Required | Optional |
|---|---|---|---|
| `/movies/[id]` | MovieHero, MovieFacts, GenreChips, CastRow, VideoGrid, WatchProviders, Reviews, Similar row | details | credits, videos, providers, reviews, similar, collection |
| `/series/[id]` | SeriesHero, GenreChips, SeasonPicker, CastRow, VideoGrid, WatchProviders, Reviews, Similar row | details | credits, videos, providers, reviews, similar |
| `/series/[id]/season/[n]` | Breadcrumbs, season header (poster, name, air date, overview), EpisodeList | details, season | none |
| `/series/[id]/season/[n]/episode/[e]` | Breadcrumbs, EpisodeView (still, number, title, air date, runtime, overview, rating), guest stars as CastRow, VideoGrid, previous/next episode links | episode, season | episode videos |
| `/people/[id]` | PersonHero (profile photo, name, known for, birthday, place of birth, biography with expand), Filmography split into Movies and Series rows sorted by date descending | person | combined credits |
| `/search?q=&page=` (dynamic) | SearchTabs (Movies, Series, People, each with count), paginated grid of the active tab | multi search | none |
| `/movies/genre/[id]?page=`, `/series/genre/[id]?page=` | genre name heading, grid, Pagination | discover, genre list | none |
| `/favorites` (dynamic) | FavoritesGrid of saved movies and series, empty state, sign-in redirect | session, favorites | none |

Parallel fetching: each detail page issues its calls with `Promise.allSettled`, then renders. `loading.tsx` per route with a skeleton that matches the layout. `error.tsx` per route with a retry button. `notFound()` on TMDB 404.

Navigation changes: Navbar gains a SearchBox (client component, 300 ms debounce, Enter or the search icon navigates to `/search?q=`; on the results page the box is prefilled). The avatar dropdown gains "Favorites". Genre chips on detail pages link to the genre routes. Season and episode pages use HeroUI `Breadcrumbs`.

## 5. Favorites

### 5.1 Data model

Drop `User.favoriteIds` (`ObjectId[]`, cannot hold TMDB integer ids, unused) and the unused `Movie` model. Add:

```prisma
model Favorite {
  id         String   @id @default(auto()) @map("_id") @db.ObjectId
  userId     String   @db.ObjectId
  mediaType  String   // "movie" | "tv"
  tmdbId     Int
  title      String   // denormalized so /favorites renders without TMDB
  posterPath String?
  createdAt  DateTime @default(now())
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, mediaType, tmdbId])
  @@index([userId, createdAt])
}
```

`User` gets `favorites Favorite[]`. Applied with `prisma db push`. Before dropping `favoriteIds`, confirm it is empty for all users; it has never been written by application code.

### 5.2 Server actions

`lib/actions/favorites.ts` (`"use server"`):

- `toggleFavorite(input: { mediaType, tmdbId, title, posterPath })` validates with zod, reads the session, upserts or deletes, returns `{ isFavorite: boolean }` or `{ error: "unauthenticated" }`.
- `getFavorites()` returns the user's favorites ordered by `createdAt` desc, or `[]` when signed out.

### 5.3 UI

`FavoriteButton` is a client component. Detail pages pass `initialIsFavorite` from the server so the first paint is correct. It uses a React Query mutation keyed `["favorites"]` with optimistic toggle and rollback on error. When the action returns `unauthenticated`, the button opens the existing `AuthModal`. `MediaCard` gets an optional compact FavoriteButton overlay; list pages fetch the user's favorite ids once and pass `isFavorite` per card.

## 6. Caching and TMDB hygiene

- `client.ts` builds URLs with `URLSearchParams`, removing the current `?&` and double `?` construction.
- Genre lists are fetched once per 24 hours through `unstable_cache`; mappers receive the genre map instead of refetching per list call.
- Search and favorites pages are dynamic. Everything else keeps 24 hour ISR. The home page stays `force-dynamic` as it is today.
- `next.config.js` `logging.fetches.fullUrl` prints the API key in dev logs; it is left as is in this work and noted for a separate change.
- `images.remotePatterns` and dropping `images.unoptimized` are out of scope; if done later, it is a separate visually verified commit.
- As each CLAUDE.md "Known quirks" entry is fixed by this work (double `?`, hardcoded image URLs), remove it from CLAUDE.md in the same PR.

## 7. Testing

- Add Vitest, React Testing Library, `@testing-library/jest-dom`, `jsdom`; script `npm test`; `/verify` skill runs it.
- Unit tests: every mapper in `lib/tmdb/*` against recorded fixtures in `lib/tmdb/__fixtures__` (captured once from real TMDB responses, committed); `paths.ts`; favorites actions with Prisma and `getServerSession` mocked.
- Component tests: `MediaCard` href per `mediaType`, `SeasonPicker` renders and links seasons, `FavoriteButton` optimistic toggle and rollback, `SearchBox` debounce and submit, `SearchTabs` counts.
- Page level: the Playwright pixel harness in the session scratchpad is copied into the repo as `scripts/visual/` (shoot, diff, behavior) with baselines under `scripts/visual/baseline/`, extended with the new routes after each sub-project, and re-baselined only when a change is intentional.

## 8. Risks

- TMDB rate limits during fixture capture and Playwright runs: keep fixtures committed, run the harness against a single server instance.
- Episode pages can be long lived URLs that hit TMDB 404 for specials (season 0); handle with `notFound()` and do not list season 0 in SeasonPicker.
- Search results mix types; `SearchHit` is a discriminated union and `MediaCard` refuses to render people, which use `PersonCard` inside `features/people`.
- Favorites list pages fetch favorite ids per request, which makes those pages dynamic when a session exists; acceptable, they are already personalized.
