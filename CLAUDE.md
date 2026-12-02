# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install            # node_modules is often absent after a fresh checkout
npm run dev            # next dev (Turbopack is the default in Next 16)
npm run build          # production build (also the closest thing to a test run)
npm run lint           # eslint . (flat config in eslint.config.mjs; no prettier)
npx tsc --noEmit       # type check (not wired into any script)
npm test -- --run      # vitest, one-shot
npm run visual:shoot -- <outDir> [baseUrl]              # Playwright: screenshot every page into outDir
npm run visual:diff -- <baseline> <candidate> <report>  # pixel-diff two screenshot sets, write an HTML report
npm run visual:behavior -- [baseUrl]                    # Playwright: click-through behavior checks, no pixels
npm run visual:signed-in -- [baseUrl]                   # seeds the test user (needs NEON_BRANCH=your-library-dev), then runs scripts/visual/signed-in/*.mjs signed in; credentials live in gitignored .env.e2e and are never printed
npx prisma migrate dev --name <change>  # create + apply a migration (uses DATABASE_URL_UNPOOLED)
npx prisma migrate deploy               # apply committed migrations (CI / production)
npx prisma studio
```

Tests: Vitest for mappers, paths and components; Playwright harness in `scripts/visual/` for pages. Re-baseline only for intentional visual changes. Deployed on Vercel.

## Stack

Next.js 16 App Router, React 19, TypeScript 5.9 (strict, `@/*` -> `./src/*`), npm, Prisma 6 + Postgres on Neon, NextAuth v4 (JWT strategy, Google/GitHub/credentials), TanStack React Query 5, Zod 4 + react-hook-form, Swiper 14.

**UI library:** HeroUI v3 (`@heroui/react` + `@heroui/styles`) on Tailwind 4. When touching UI, use the `heroui-react` skill and the heroui-react MCP tools; never write HeroUI v3 API from memory. The image lightbox (`features/common/Lightbox.tsx`) uses HeroUI v3's controlled `Modal.Backdrop isOpen/onOpenChange` form with no `<Modal>` wrapper, the same shape `VideoItem.tsx` uses; its RTL test stubs `@heroui/react` because React Aria's overlay needs `matchMedia`/`ResizeObserver`, which jsdom lacks — the real overlay is covered by the behavior harness.

Version ceilings, do not bump past without checking: ESLint 9 (eslint-config-next 16 plugins crash on ESLint 10), TypeScript 5.x (typescript-eslint refuses TS 7 and tsgo cannot resolve `swiper/css` imports).

## Layout

- `src/app/` routes: `/`, `/trending?type=&window=&page=`, `/movies?list=`, `/movies/[id]`, `/movies/genre/[id]?page&sort&year&rating&lang`, `/series?list=`, `/series/[id]`, `/series/[id]/season/[seasonNumber]`, `/series/[id]/season/[seasonNumber]/episode/[episodeNumber]`, `/series/genre/[id]?page&sort&year&rating&lang&status`, `/people`, `/people/[id]`, `/search`, `/keywords/[id]?type=&page=`, `/networks/[id]?page=`, `/favorites`, `/auth`, `/profiles` (the account page), `/api/auth/[...nextauth]`, `/api/search`. The avatar menu links to `/watchlist`, which does not exist yet.
- `src/app/paths.ts` builds all internal hrefs, including `paths.watchlist(tab?, page?)`. Use `paths.*()`, not string literals.
- `src/features/{auth,common,favorites,media,movies,people,search,series,profiles}` feature modules; `src/components/` shared UI; `src/lib/{tmdb,types,queries,auth,actions,db}`.
- `src/lib/tmdb/` (`client.ts`, `images.ts`, `genres.ts`, `discover.ts`, `videos.ts`, `credits.ts`, `movies.ts`, `series.ts`, `seasons.ts`, `people.ts`, `providers.ts`, `reviews.ts`, `collections.ts`, `search.ts`, `trending.ts`, `recommendations.ts`, `keywords.ts`, `externalIds.ts`, `gallery.ts`, `networks.ts`, `certifications.ts`; raw types stay inside). `credits.ts` now also maps the `crew` array (`getMovieKeyCrew`), `people.ts` also serves `/person/popular` (`getPopularPeople`), and `series.ts` maps `created_by`/`networks`.
- No middleware. Route protection is per-page via `getCurrentUser()` in `src/lib/queries/apiAuth.ts` (server action, React `cache`d; returns `null` when signed out *or* when the session's user row no longer exists, e.g. the account was deleted in another browser, and never redirects itself, so callers do the redirect; the user it returns omits `hashedPassword`); the client hook `useCurrentUser` holds the loading state until hydration to avoid a React #418 mismatch on `/profiles`.
- `/profiles` is the account page: `features/profiles/AccountView.tsx` (name form, library counts, danger zone), `force-dynamic`, signed-out visitors redirected to `/auth`, no `loading.tsx`. Its pixel baselines were removed from `scripts/visual/baseline/`; it is exercised by `scripts/visual/signed-in/account.mjs`. The avatar menu (`components/NavbarAuthAvatar.tsx`) has Account and Watchlist entries.
- Your Library mount points: `features/library/HeroLibraryControls.tsx` renders in both detail views' heroes and hosts `StatusControls` (`features/library/`) and `RatingControl` (`features/ratings/`); `app/page.tsx` mounts `ContinueWatching` (`features/series/`) and `BecauseYouLiked` (`features/media/`) above `TrendingRow`. All four currently render `null` and are filled by later sub-projects. Shared types are in `src/lib/types/library.ts`.
- Standing rule for library UI: every new library control and row renders nothing when signed out, so the signed-out pixel baselines stay valid, and no awaited database read is added before a detail page's first byte.
- HeroUI `Link` has no router: `src/providers/AriaRouterProvider.tsx` wires `RouterProvider` to `router.push`. Remove it and every HeroUI link becomes a full page load.
- Navbar and Pagination are hand-built (HeroUI v3 has neither); the dropdown backdrop blur is `DropdownBackdrop.tsx`.
- `features/media/DiscoverFilters.tsx` and `features/media/TrendingToggle.tsx` are URL-driven client components: they hold no state, render HeroUI `Select`/`Tabs`, and push a href built by `paths.*`. `DiscoverFilters` exports the pure `nextDiscoverHref` so the URL contract is unit-tested without driving a popover in jsdom; its per-filter wrapper `div`s carry `data-filter="sort|year|rating|lang|status"`, which the Playwright behavior checks select on.
- `Heading` only implements `as="h2"`; `h1` and `h3`–`h6` render empty elements and drop their children, so page titles use a raw `<h1>` (see `PersonHero.tsx`, `SeasonView.tsx`).
- The Navbar's desktop search field is the search overlay's trigger, not an input: `CommandPalette` renders a button wearing `SEARCH_SHELL_CLASSES` (exported by `SearchBox.tsx`) that opens `CommandPaletteDialog` on click, and Ctrl/Cmd+K opens the same overlay from anywhere. There is no separate ⌘K button. The real `SearchBox` (typing, Enter goes to `/search`) renders only inside the mobile menu, as `id="search-mobile"`. The Navbar also carries a "People" link between the Tv Shows dropdown and the disabled Torrent Search entry, rendered in both the desktop bar and the mobile menu by the shared `NavbarLinks`; below `lg` the desktop bar hides that Torrent Search entry (`NavbarLinks inMenu` keeps it in the menu) because the row does not fit beside the search field at 768px.
- `src/lib/params.ts` is the only place `?page=` and numeric route segments are parsed: `parsePage(raw)` clamps to >= 1 (lenient — a page number only ever reaches TMDB as a number) and `parseId(raw)` is strict `/^\d+$/`, returning `null` for callers to map to `notFound()`. Never re-inline either one.
- `src/lib/metadata.ts` is the only place page metadata is built. `buildMetadata({ title, description?, image? })` produces the `"<Name> | Watch Wave"` title, the description fallback and the `w780` openGraph/twitter image; `image` is a TMDB **backdrop path**, not a URL. Every page's `generateMetadata` funnels through it and **must not throw** — catch the TMDB call and return `buildMetadata({ title: "<generic>" })` on failure, so the page body is still what calls `notFound()`. `siteUrl()` (same file) reads `NEXT_PUBLIC_SITE_URL`, falling back to `https://${VERCEL_PROJECT_PRODUCTION_URL}` and then `http://localhost:3000`, and is used by `app/sitemap.ts` and `app/robots.ts`.
- `app/sitemap.ts` lists the static routes, every `?list=` kind and every genre page for both media types, degrading to the static routes if the genre catalogue fetch fails. `app/robots.ts` disallows `/api/`, `/auth`, `/profiles`, `/favorites`.
- `MediaCard`'s outer element is a plain, non-interactive `<div>`; the card's real link is a sibling, absolutely-positioned `next/link` `Link` inside the `Card` (`aria-label={media.title}`, `z-[15]`, above the image and footer, below the favorites overlay's `z-20`). The favorites `<button>` is never nested inside that anchor — a `<button>` inside an `<a>` is invalid HTML and a nested-interactive a11y hazard — so the overlay div no longer needs `preventDefault`/`stopPropagation`. `mediaHref(media)` is still exported from `MediaCard.tsx` — `Billboard.tsx` imports it.
- `useIsHydrated()` lives in `src/hooks/useIsHydrated.ts` and is shared by `useCurrentUser` and `RecentlyViewed`. Any client component whose first render depends on a browser-only value must gate on it, or React #418 follows.

## Data flow

- TMDB is fetched only in Server Components via `tmdbFetch()` in `src/lib/tmdb/client.ts` (24h `revalidate`, throws `TmdbError`; views map 404 to `notFound()`). Mappers are pure and unit-tested against `src/lib/tmdb/__fixtures__`. List kinds are `MOVIE_LISTS` / `TV_LISTS`; unknown `?list=` → `notFound()`. Optional sections (cast, filmography, videos, similar) catch their own errors, `console.warn`, and render nothing; required data (details, person) maps TMDB 404 to `notFound()` and lets other errors reach the route's `error.tsx` (pattern: `src/app/people/[id]/error.tsx`). Movie and series detail pages also render watch providers (`PROVIDER_REGION = "US"` only), the first page of reviews (capped at 5 in the UI), and, for movies with a `belongs_to_collection`, a `#collection` grid — all three follow the same optional-section catch/`console.warn`/empty-render pattern, each behind its own `Suspense`. Season and episode pages treat show, season and episode as required data, fetched together with `Promise.all`; `SeasonPicker` reads the season list already present on `TvShowDetails` and never lists season 0.
- Genre pages resolve the browsed genre id against the full genre catalogue (`getMovieGenres`/`getTvGenres`) before calling `discoverMovies`/`discoverTvShows`; an id absent from that catalogue maps to `notFound()`, the same as an unknown `?list=` kind. `GenreChips` re-resolves a detail page's already-fetched genre *names* back to ids via the same catalogue, since `MediaSummary.genres` stores names, not ids, and degrades to plain unlinked chips if that catalogue fetch fails.
- `currentUserId()` (`src/lib/auth/currentUserId.ts`) is the one place a server action turns the NextAuth session into a user id (`null` when signed out or the user row is missing); `favorites.ts` and `account.ts` both use it. `src/lib/actions/account.ts` has `updateName`, `deleteAccount` (requires the typed email to match; relies on `onDelete: Cascade` on every user relation, and the client then signs out) and `getLibraryCounts`.
- Sign-up signs in from the client: `CreateAccountForm` calls `signIn("credentials", { redirect: false })` after `createAccount` returns `success`, then does a full load of `/` (`window.location.assign`), because `useCurrentUser` caches with `staleTime: Infinity`. If the sign-in fails it shows "Account created. Please sign in.". Sign-in via `LoginForm` also lands on `/`.
- `/favorites` requires a session: `FavoritesView` calls `getCurrentUser()` (`src/lib/queries/apiAuth.ts`) and redirects to `/auth` when signed out; `src/lib/actions/favorites.ts` (`toggleFavorite`, `getFavorites`, `getFavoriteKeys`) reads the NextAuth session server-side on every call and treats a missing session as `{ error: "unauthenticated" }` for the mutation or an empty result for the reads, rather than throwing. `/favorites` is `force-dynamic` (personalized per request).
- Home page is `force-dynamic`.
- React Query global `staleTime` is 10s; `useCurrentUser` uses `Infinity`.
- `/search` (`force-dynamic`) has no optional sections — `searchMulti` is the route's only fetch, and anything but a blank query reaching `error.tsx` on failure; a blank `q` renders a prompt state, not `notFound()`. TMDB's `/search/multi` paginates across movie/tv/person together, so the per-kind counts `SearchTabs` shows are only ever counts for the current page.
- "Recently viewed" is client-only and never touches the server: `src/lib/recent.ts` holds the pure storage rules (key `ww:recent:v1`, max 12, dedupe by `mediaType:id`, newest first, corrupt entries filtered out, every access in a try/catch), `RecordRecentlyViewed` (renders null) writes on mount in both detail views, and `RecentlyViewed` renders the newest `RECENT_DISPLAY` (4) as a home-page row — nothing until hydrated, nothing when empty, so a fresh browser context (what the pixel harness uses) is unchanged.
- `ShareButton` (detail heroes, immediately left of the favorites heart) uses `navigator.share` where available and `navigator.clipboard.writeText` + a HeroUI `toast` otherwise. A dismissed share sheet (`AbortError`) is a decision, not a failure, and does not fall through to the clipboard. HeroUI v3 **does** ship `Toast`; `<Toast.Provider />` is mounted once in `src/providers/providers.tsx`.
- `/trending` reads `?type=movie|tv|person&window=day|week&page=`; an unknown `type`/`window` silently falls back to `movie`/`day` (never `notFound()`), while the list itself is required data (TMDB 404 → `notFound()`). `getTrendingMedia`/`getTrendingPeople` live in `src/lib/tmdb/trending.ts`; `getMovies("trending")`/`getTvShows("trending")` are unrelated and still hit `/trending/{movie,tv}/day` for the home Slider and the `?list=trending` pages.
- The home page's "Trending This Week" row (`features/media/TrendingRow.tsx`) is an optional section: it catches, `console.warn`s and renders nothing, so a TMDB outage cannot blank the home page.
- Genre pages parse their filters with `parseDiscoverQuery` (`src/lib/discoverQuery.ts`, a zod `safeParse` per field): an invalid `sort`/`year`/`rating`/`lang`/`status` value is dropped and the default is used — only an unknown genre *id* still `notFound()`s. `src/lib/tmdb/discover.ts`'s `discoverParams` is the single place `DiscoverQuery` becomes TMDB params; `sort=rating` and `minRating` both want a `vote_count.gte`, and the larger (200) wins. `language` maps to `with_original_language`, never to `language` (which `tmdbFetch` pins to `en-US`).
- Both detail pages end with `RelatedSection` (`features/media/RelatedSection.tsx`), which `Promise.allSettled`s "similar" and "recommendations" and hands both to the client `RelatedTabs`. Each side is optional: if one fails or is empty the other renders as a plain titled grid with no tabs, and if both are empty the section renders nothing.
- `Pagination` rebuilds the next URL from `URLSearchParams`, so every other query param (`list`, `q`, `tab`, and all the discover filters) survives a page change, and the highlighted page number is read from the URL rather than component state.
- `/api/search?q=&page=` is the only Route Handler that touches TMDB: it runs `searchMulti` server-side and answers `Paginated<SearchHit>` with `Cache-Control: public, s-maxage=60`; a blank `q` is an empty page with HTTP 200 (not an error, not a 404), `q` is trimmed and truncated at 100 characters, a `TmdbError` becomes 502 `{ error: "upstream" }` and anything else 500 `{ error: "internal" }`, both `no-store`. `CommandPalette` (Ctrl/Cmd+K, or clicking the desktop navbar search field) is the only client-side consumer — it debounces 250 ms, fetches through TanStack `useQuery` with a 60 s `staleTime`, shows at most 8 hits plus a "Search all results" row, and renders "Search is unavailable" for any non-OK response. `KeyCrew` (under `MovieFacts`/`SeriesFacts` on both detail pages) is an optional section: movies fetch it with `getMovieKeyCrew` and catch/`console.warn`/render nothing, while series read the already-fetched `TvShowDetails.creators`, so a show TMDB credits to nobody (e.g. `51025`) renders no crew row at all.
- `/people` is required data — `getPopularPeople` is its only fetch, `/person/popular` has no 404 case, so the page never calls `notFound()` and any failure reaches `app/people/error.tsx`.
- Detail pages carry five more optional sections, each with its own `Suspense` and its own catch/`console.warn`/empty render: keywords (`getMovieKeywords`/`getTvKeywords`, chips linking to `/keywords/[id]`), external links (`externalIds.ts` maps TMDB's bare handles to full URLs in the mapper, so components never build a service URL; an `nm`-prefixed IMDb id links to `/name/`, anything else to `/title/`), images (`gallery.ts`, `GALLERY_LIMIT = 12` per list, sorted by `vote_count` desc; episodes return a flat `stills` list; every `/images` call also passes `include_image_language: "en,null"` because TMDB treats the shared `client.ts`'s default `language=en-US` as a hard content filter on that endpoint, not a preference, otherwise dropping most untagged/non-English images), and the US certification (`certifications.ts`, `CERTIFICATION_REGION = "US"`, movies prefer release type 3 = theatrical). `lib/tmdb/images.ts` stays client-safe — all server-side image fetching lives in `gallery.ts`.
- `MovieFacts`/`SeriesFacts`/`PersonHero` stay synchronous and take optional `ReactNode` slots (`certification`, `links`) that the detail views fill with `Suspense`-wrapped async components, so the badge and link rows stream without blocking the page while still rendering inside the facts block.
- `/keywords/[id]` and `/networks/[id]` follow `GenreGridView`: the keyword (`getKeyword`) and network (`getNetwork`) headers are required data — a TMDB 404 maps to `notFound()` — while the grid comes from `discoverMovies({ keywordId })` / `discoverTvShows({ keywordId | networkId })` inside `MediaGrid`'s own `Suspense`. `/keywords/[id]` defaults to `type=movie`; an unknown `type` falls back to it rather than 404ing.

## `loading.tsx` and HTTP 404 (do not undo)

A `loading.tsx` at **any** segment wraps that segment in a Suspense boundary, and
Next flushes the response head — status included — as soon as the outermost
boundary emits its fallback, before the page body can throw. `notFound()` then
degrades to a client-side swap of the not-found UI under an already-sent `200`.

**Rule: no route whose required data can call `notFound()` may have a
`loading.tsx` at its segment or any ancestor** — which includes the root
`src/app/loading.tsx`, now deleted. Only `/search` and `/favorites` have one,
because neither can 404. A `<Suspense>` *inside* a page or view is fine as long
as the required data was awaited before it; that is how `/movies?list=`,
`/series?list=`, `GenreGridView` and the home page's rows keep their skeletons.

Detail, season, episode and person pages have no skeleton by design: the page
*is* its required data, so a skeleton could only be shown by streaming a 200
first. Next keeps the previous page on screen during the wait.

Behavior checks 33 and 34 in `scripts/visual/behavior.mjs` assert the status
codes. Adding a `loading.tsx` to a 404-capable route will fail them.

## Env vars

```
DATABASE_URL, DATABASE_URL_UNPOOLED, NEXTAUTH_SECRET, GITHUB_ID, GITHUB_SECRET,
GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, TMDB_API_KEY, TMBD_BASE_URL, TMBD_IMAGE_BASE_URL,
NEXT_PUBLIC_SITE_URL
```

`TMBD_IMAGE_BASE_URL` is read by `src/lib/tmdb/images.ts` and exposed to client components through `next.config.js`'s `env` block, so its value is inlined at build time (changing it on Vercel needs a rebuild); when unset it silently falls back to `https://image.tmdb.org/t/p`.

`NEXT_PUBLIC_SITE_URL` is optional and used only by `app/sitemap.ts` and `app/robots.ts` (through `siteUrl()` in `src/lib/metadata.ts`); when unset they fall back to `https://${VERCEL_PROJECT_PRODUCTION_URL}` (set automatically on Vercel), then to `http://localhost:3000`. Both routes are prerendered at build time, so the value is effectively build-time: changing it on Vercel needs a rebuild.

`TMBD_BASE_URL` is misspelled on purpose (matches `.env` and Vercel). Do not rename it. `NEXTAUTH_JWT_SECRET` exists in `.env` but is unused.

## Database (Neon Postgres)

The database is Postgres on Neon, project `lingering-darkness-45069948`, branch `production`; the repo is linked through the gitignored `.neon` file. The old MongoDB Atlas cluster was deleted, so no data was carried over. `prisma/schema.prisma` uses cuid string ids, and schema changes go through committed migrations in `prisma/migrations/`, never `db push`.

- `DATABASE_URL` is Neon's **pooled** connection string (runtime); `DATABASE_URL_UNPOOLED` is the **direct** one, which Prisma Migrate requires (`directUrl`). `neon link --project-id lingering-darkness-45069948 --branch production -y` pulls both into `.env`; the Vercel ↔ Neon integration sets the same two names in production.
- `Favorite` has `@@unique([userId, mediaType, tmdbId])`, so a double-clicked heart cannot store a duplicate row (Prisma raises `P2002`).
- Your Library tables are defined in `prisma/schema.prisma`: `WatchStatus`, `Rating`, `EpisodeWatch`, `RecentView` and the `WatchState` enum. They ship in the single migration `20261202193000_your_library`, which also carries the `Rating_value_check` CHECK (`value` BETWEEN 1 AND 10) that Prisma cannot express, so that constraint lives only in the migration SQL. It is applied to the Neon dev branch `your-library-dev`, not to production: production still needs `npx prisma migrate deploy` before this work is pushed to `main`.
- Development for this program targets the Neon branch `your-library-dev`; `scripts/visual/seed-e2e-user.mjs` refuses to run unless all three hold: `NEON_BRANCH=your-library-dev`, the non-secret `NEON_DEV_ENDPOINT` (the dev branch's `ep-…` id) is set, and the hostnames of both `DATABASE_URL` and `DATABASE_URL_UNPOOLED` match that endpoint (`seedAllowed` in `scripts/visual/seed-guard.mjs`).
- CI: `.github/workflows/ci.yml` runs lint, `tsc`, tests and build on every push with placeholder env values and no repository secrets, so nothing in it reaches a real service. The signed-in harness (`scripts/visual/signed-in.mjs`, `seed-e2e-user.mjs`, `signed-in/*.mjs`) is local-only and is not run in CI.

## Styling

Dark mode only: `<html className="dark">`. `src/app/globals.css` pins HeroUI's dark tokens (`--surface`, `--field-*`, `--default`, `--accent` = `#e50914`, `--backdrop`) to the values the old NextUI theme produced; change those and the whole app shifts. Body `bg-zinc-900`. `images.unoptimized: true` in `next.config.js`.

## Known quirks (do not "fix" as a side effect of unrelated work)

- `logging.fetches.fullUrl: true` prints TMDB URLs with the API key in dev logs.

## Git

Feature branches, PR to `main`. Never commit directly to `main`.
