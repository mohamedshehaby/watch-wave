# Visual regression harness

Playwright-based pixel/behavior regression harness for watch-wave. Captures full-page
screenshots at three viewports (390/768/1440) for 19 pages, diffs them against a
committed baseline, and runs scripted interaction/navigation checks in a real browser.

The two detail pages (`/movies/[id]`, `/series/[id]`) are shot against fixed TMDB ids
(`969681` for movies, `51025` for series), hardcoded as `MOVIE_DETAIL_ID` /
`SERIES_DETAIL_ID` in `shoot.mjs`, rather than whatever a live "popular" list ranks
first. This keeps the `movies-969681-*` / `series-51025-*` slugs — and thus the
committed baseline filenames — stable across runs. If the fixed page ever stops
returning HTTP 200 (e.g. TMDB removes the title), `shoot.mjs` falls back to the
original click-through discovery from `/movies?list=popular` / `/series?list=popular`
and logs which path it used.

As of sub-project D, `MediaCard` renders a real `<a href>`, so `shoot.mjs`'s
`discoverDetailHref` now resolves a detail page through its preferred
`a[href^="/movies/"]` path rather than the `h4.truncate` click-through fallback.
The fallback is kept for the case where a list page returns no cards at all.

The person detail page (`/people/[id]`) is shot against a fixed TMDB person id
(`287`, slug `people-287`) for the same reason — a stable, committed baseline
filename independent of any list ranking.

The `/people` page (slug `people`) — the popular-people grid — is shot like the
other list pages (`movies-popular`, `series-popular`, etc.): no fixed resource to
pin, so it's subject to the same live-ranking drift described in "Live data
drift" below.

`/movies/634649` (slug `movies-634649`) is shot fixed, like the other detail pages,
specifically to exercise Watch Providers and the collection "Part of" link: the
`MOVIE_DETAIL_ID` baseline (`969681`) has no US watch-providers data.

The season (`/series/[id]/season/[n]`) and episode
(`/series/[id]/season/[n]/episode/[e]`) pages are shot against Game of Thrones
(`1399`, season 1, episode 1) rather than the `SERIES_DETAIL_ID` (`51025`,
Paradise Hotel) used for the series detail page: Paradise Hotel has 48-episode
seasons, which makes for an unreasonably long season page screenshot, and its
episodes carry no guest stars, so it can't exercise the Guest Stars row that
the episode page renders.

The two genre pages (`/movies/genre/[id]`, `/series/genre/[id]`) are shot against the
shared brief's fixed genre ids — `28` (Action) for movies, `18` (Drama) for series —
hardcoded in `shoot.mjs` as the `movies-genre-28` / `series-genre-18` slugs, so the
baseline filenames stay stable regardless of which genres TMDB might otherwise rank
first.

`/trending` (slug `trending`) is shot with no query string, i.e. the default
movie/day view. Like the `?list=` pages it is a live TMDB ranking — see "Live
data drift" — and its two tab strips (type and window) are exercised by
behavior check 21 rather than by extra screenshots.

The keyword page (`/keywords/9715`, slug `keywords-9715`) and the network page
(`/networks/213`, slug `networks-213`) are shot against the shared brief's fixed
ids — keyword 9715 is "superhero", network 213 is Netflix — so the baseline
filenames stay stable. Both are grid pages driven by `/discover`, so their card
content drifts the same way a `?list=` page's does; see "Live data drift".

The search page (`/search?q=matrix`, slug `search-matrix`) is shot with a fixed
query so the slug/baseline filename stays stable across runs — but unlike the
detail pages above, this does **not** pin a fixed resource. `/search/multi` is
a live ranking endpoint: TMDB can change which movies/series/people match
"matrix" and in what order at any time, independent of any code change here.
See "Live data drift" below.

`/favorites` (slug `favorites-signed-out`) is shot signed-out: the harness has no
authenticated session, so the page redirects server-side to `/auth` and the
screenshot looks identical to the `auth` page — the redirect itself is confirmed via
the manifest's `finalUrl` field rather than the pixels.

## Setup

```bash
cd scripts/visual
npm install
```

Playwright needs a Chromium build; if `npm install` doesn't fetch one automatically,
run `npx playwright install chromium` once.

## Running

1. Build and start the app on port 3100 (the harness's default `baseUrl`):

   ```bash
   npm run build
   PORT=3100 npm run start &
   ```

2. Shoot screenshots into a candidate directory:

   ```bash
   npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3100
   ```

3. Diff the candidate against the committed baseline:

   ```bash
   npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
   cat scripts/visual/out/report/report.md
   ```

   Pixel threshold is 0.1 (pixelmatch per-pixel), fail threshold is >0.5% mismatched
   pixels for a given screenshot. The report also diffs each page's manifest entry
   (title, img/link counts, headings, console-error count) so structural breakage
   (e.g. a crashed page, a missing section) shows up even when it doesn't cross the
   pixel threshold.

4. Run the behavior and SPA-navigation checks:

   ```bash
   npm run visual:behavior -- http://localhost:3100
   ```

   This runs `behavior.mjs` (37 interaction checks: nav dropdown, mobile menu,
   pagination, video dialog, auth validation/toggle, focus/tab order, a cast card
   client-side navigation from a movie page to `/people/[id]`, the person page's
   filmography expand/navigate, a season picker client-side navigation to
   `/series/[id]/season/[n]`, an episode page's guest stars row plus
   next/previous navigation, a genre chip on a movie page navigating client-side to
   its genre page, genre page pagination advancing to page=2 with a different
   first card, watch providers rendering plus expanding a review, the "Part of"
   collection link scrolling to the collection grid, the navbar search box's
   client-side navigation to `/search` with tabs/cards, the People tab's
   pagination, the signed-out favorite heart opening the auth modal without
   navigating, the favorite heart's initial unpressed state/aria-label, the
   `/trending` type/window tabs, the genre page's sort filter resetting the page
   and changing the grid, the detail page's Similar/Recommended tab switch,
   pagination preserving other query params without duplicating `page`, HTTP
   404 status on /movies/0, /series/0, /people/0, an unknown ?list=, an
   unknown movie and series genre id, and an unknown season/episode, HTTP 200 on
   the matching valid pages, a MediaCard anchor's href matching the page it
   opens, the share button copying the page URL to the clipboard (in a context
   granted clipboard-read/clipboard-write), and the Recently Viewed row being
   absent in a fresh context and present after one detail-page visit; checks
   25–28: Cmd/Ctrl+K opening the command palette and Enter navigating
   client-side to a result, the palette's arrow-key highlight movement and Escape
   closing it, the navbar "People" link opening `/people` with its pagination
   advancing to page=2, and KeyCrew's "Directed by" link on a movie page
   navigating client-side to the person page; checks 29–32: a keyword chip
   navigating client-side to its keyword page, keyword-page pagination, the
   image lightbox opening/stepping/closing, and the network page's header and
   grid)
   followed by `spa-nav.mjs` (5 checks that internal links navigate client-side,
   without a full document reload).

   Note: `npm run visual:behavior` chains `behavior.mjs && spa-nav.mjs` in one npm
   script, so a `--` arg after it is appended by npm to the end of that whole
   chained command line and only reaches `spa-nav.mjs`, not `behavior.mjs`.
   Against a non-default port, run `node scripts/visual/behavior.mjs <baseUrl>`
   directly instead (as done for this run, against `http://localhost:3104`).

   Check 62 asserts that the five cached (ISR) detail routes, and one `/ar` path, answer
   `Cache-Control` with `s-maxage=86400`: a session, cookie, header or `searchParams` read added to
   one of those pages makes Next render it per request again, silently, and the header is the only
   sign. It means something only against a production build (`npm run build && npx next start`):
   `next dev` never sends the header, so the check first reads the prerendered `/auth` as a control
   and reports `SKIPPED` (as a PASS line) when that has no `s-maxage` either.

   Checks 63-74 came with the second audit round:
   - 63-65, the hero. 63 drives the home carousel (takes about a minute): one `<h1>`, 20 slide
     links of which one is a Tab stop, "Pause the slideshow"/"Play the slideshow", Tab from the
     button to the slide on show, two quick ArrowRights then Tab away with the focus staying away
     and autoplay resuming, 20 ArrowRights visiting 20 distinct titles, Enter opening the title, no
     movement under `prefers-reduced-motion`, and on `/ar` slide links under `/ar` with ArrowLeft as
     next. 64 opens a trailer on `/movies/969681` with Enter (frame titled, focus back on the
     button after Escape) and reads the lightbox's "Image 2 of N" live region. 65 counts one
     non-empty `<h1>` on two `?list=` pages, `/series/51025` and an Arabic list page.
   - 66-68, the site shell: the six security headers on a page, an API route and `/tuner/`, with
     `no-referrer` kept on the token URLs and the feed, and the relay keeping its own CSP; the skip
     link (hidden, first Tab stop, visible on focus, Enter moves focus to `main#main`) with the
     banner, named navigation and footer credits; and, at 390 px, the menu toggle's focus ring, the
     page under the open menu being inert for 40 Tabs, and Escape returning focus.
   - 69-71, the auth forms and the bundle: `autocomplete` tokens on sign-in, sign-up and forgot;
     no script loaded by home, a detail page, `/search` or `/auth` contains zod's locale strings;
     and sign-in shows both validation messages without posting.
   - 72-74, metadata. 72: JSON-LD that parses on movie, series, season, episode and person pages
     in both languages; a season or episode page (season 0 included) carries its own `TVSeason` or
     `TVEpisode` plus the `BreadcrumbList` its breadcrumbs show, and every crumb is asked of the
     server and must answer 200. 73: the home page's share tags in both languages (one
     `/share.png`, never under `/ar`, 1200x630, a `summary_large_image` card), the served file's
     real type, size and weight, no rule of robots.txt's `*` group matching it, and a person's
     `h632` portrait still a `summary` card. 74: descriptions of at most 160 characters, with
     `/movies/999999999` still a 404 under the root error boundary.

5. When done, kill the server: `kill $(lsof -ti:3100)`.

## Re-baselining

**Only re-baseline images for an intentional change, in the same PR as that change,
with the reason stated in the commit message.** A FAIL you don't understand is a
regression until proven otherwise — read the `*.diff.png` in the report directory
(via the Read tool or an image viewer) before deciding anything, including whether
it's "just" live-data drift (see below).

To re-baseline a specific slug after confirming the diff is intentional:

```bash
cp scripts/visual/out/candidate/<slug>-*.png scripts/visual/baseline/
node -e '
const fs=require("fs");
const b=JSON.parse(fs.readFileSync("scripts/visual/baseline/manifest.json"));
const c=JSON.parse(fs.readFileSync("scripts/visual/out/candidate/manifest.json"));
b.pages=b.pages.map(p=>p.slug==="<slug>"?c.pages.find(q=>q.slug===p.slug):p);
fs.writeFileSync("scripts/visual/baseline/manifest.json",JSON.stringify(b,null,2));
'
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
```

Repeat the `cp`/manifest-splice for each slug being re-baselined, then re-run
`visual:diff` once at the end and confirm the report shows PASS for those slugs and
"Manifest differences: None" (or only the differences you expect and can explain).

**2026-09-11 — Cast section:** `movies-969681-*` was re-baselined in the same PR that
added the `/people/[id]` page: the new Cast row (between the billboard and Trailers)
pushes every section below it down, so all three viewports diffed as "dimensions
differ" even though the only actual change is the new section — confirmed by reading
the diff PNGs before re-baselining. `series-51025-*` was **not** re-baselined: TMDB
returns an empty cast for that title, so no Cast row renders there and the page came
back byte-identical to the existing baseline. `people-287-*` was added as a new
baseline (previously absent).

2026-09-11 — Seasons section: series-51025 re-baselined for the SeasonPicker added above the Cast row.

2026-09-12 — Genre chips: movies-969681 and series-51025 re-baselined for the genre chip row added above the rest of each detail page's content.

2026-09-12 — Detail enrichment: movies-969681 re-baselined for the new Facts block, Reviews section (12 real reviews) and Collection grid (Spider-Man (MCU) Collection); series-51025 re-baselined for the new Facts block only (no US watch providers or reviews for that title). movies-634649 added as a new baseline to cover Watch Providers and the "Part of" collection link.

2026-09-12 — Live TMDB ranking drift: home, movies-popular, movies-top_rated and series-popular also failed in the same run above, unrelated to the detail-enrichment code change. Read every *.diff.png before re-baselining: in each case the diff was confined to card content — different posters/titles/ratings appearing in the grid (e.g. a single "Top rated" card, several "Popular" cards) — with no change to layout, spacing, card chrome, the nav bar or pagination. Re-baselined in the same commit per the live-data-drift rule above; code unchanged.

2026-09-12 — Search box in the navbar: every existing page's baseline (11 slugs
x 3 viewports = 33 images) was re-baselined in the same PR that added the
navbar SearchBox, since the box is mounted once in the root layout's Navbar
and therefore changes the top-right region (desktop) and the mobile menu
drawer (390px) of every page. `search-matrix-*` was added as a new baseline
(previously absent). Confirmed via the diff PNGs that no page's change extends
beyond the navbar/mobile-menu region before re-baselining.

2026-09-12 — Favorites heart button: movies-969681 and series-51025 (and movies-634649, if present) re-baselined for the new FavoriteButton overlay in the billboard's top-right corner. favorites-signed-out added as a new baseline (redirects to /auth with no session in the harness). home, movies-popular, movies-top_rated, series-popular and movies-genre-28 also failed in the same run, unrelated to the heart-button change; read every *.diff.png before re-baselining and confirmed the diff was confined to card content (different posters/titles/ratings, including a one-image-count shift on series-popular reported under "Manifest differences") with no change to layout, chrome, or the nav bar — re-baselined in this commit per the live-data-drift rule (movies-genre-28 wasn't previously named in the rule's page list above; it's driven by the same kind of live `discoverMovies` ranking as the other list pages, so it's added to that list now too).

2026-09-12 — Discovery (sub-project A): `trending` added as a new baseline.
`home` re-baselined for the new "Trending This Week" row; `movies-genre-28` and
`series-genre-18` for the new DiscoverFilters row; `movies-969681`,
`series-51025` and `movies-634649` for the Similar grid becoming a
Similar/Recommended tab strip (on `series-51025` TMDB returned no similar titles
but did return recommendations, so that page's heading changed from "Similar Tv
Shows" to "Recommended Tv Shows" and it renders as a single titled grid rather
than a tab strip). Every remaining slug was re-baselined at 768 and 1440 only,
for the new "Trending" link in the navbar link row (390 is unaffected: that row
is `hidden sm:flex`) — the same whole-baseline refresh the navbar SearchBox
required earlier on 2026-09-12. Separately, `movies-popular`, `movies-top_rated`,
`search-matrix` and `series-popular` were re-baselined at all three viewports
including 390: those four also drifted on live TMDB ranking in this run,
unrelated to any code change here. All diff PNGs were read first; in every drift
case the diff was confined to card artwork/titles with layout, spacing, card
chrome, headings and pagination unchanged. After re-baselining, the report is
51/51 PASS.

2026-09-12 — Quality and polish (sub-project D): movies-969681, series-51025 and
movies-634649 re-baselined for the new ShareButton, which sits immediately left of
the favorites heart in the billboard's top-right corner. No new slugs: D ships no
new page.

Expect a manifest-only `linkCount` rise on every page that renders cards (home,
both genre pages, every ?list= page, search-matrix, both detail pages). MediaCard
is now a real `<a href>` rather than a `<div onClick={router.push}>`, so
`a[href]` counts more elements on those pages. This is intentional and shows under
"Manifest differences", not as a pixel diff.

`home` must NOT show a "Recently Viewed" row in any screenshot: shoot.mjs uses a
fresh browser context per page, localStorage is empty, and RecentlyViewed renders
nothing when empty and nothing before hydration. A row appearing in a shot is a
regression in that guard, not drift.

2026-09-12 — Search palette and people: every existing slug's 768 and 1440
baselines were re-baselined because the navbar (root layout) gained a "People"
link and a ⌘K palette trigger; `movies-969681` and `movies-634649` were also
re-baselined at 390 for the new KeyCrew row under MovieFacts. `series-51025`
was NOT re-baselined at 390: TMDB reports an empty `created_by` for Paradise
Hotel, so KeyCrew renders nothing there and a 390 diff on that slug would be a
regression. `people-*` was added as a new baseline. Confirmed via the diff PNGs
that no page changed outside the navbar strip and (on movie pages) the crew row
before re-baselining.

In the same run, seven slugs also failed at 390 — `home`, `movies-popular`,
`movies-top_rated`, `series-popular`, `search-matrix`, `movies-genre-28` and
`series-genre-18` — which the navbar/KeyCrew changes above do not explain (the
navbar's changed elements are hidden below `sm`/`md`, and none of these slugs
render KeyCrew). The baseline was captured at 2026-09-12T03:26:25Z and the
candidate at 2026-09-12T12:52:32Z, ~9.5 hours apart. Direct pixel/content
inspection (not just the diff PNGs) confirmed this is TMDB live-list-data
drift, not a code-driven change: e.g. `movies-popular`'s "Popular" grid gained
a new "Drawn Together" entry not present in the baseline, "Moana"'s rating
moved 6.9 -> 7.0, and cards reordered — matching ratings/positions changing
on their own, with no layout, chrome, or navbar difference beyond what's
already accounted for above. Re-baselined in this commit per the live-data-drift
rule; code unchanged for these seven slugs beyond the navbar addition they
already share with every other page.

2026-09-12 — Detail depth: movies-969681, movies-634649, people-287 and
series-1399-season-1-episode-1 re-baselined for the sections this sub-project adds — a US
certification chip and an external-links row inside the facts block, an Images row between
Trailers and Watch Providers (a Stills row in the same spot on the episode page), and a Keywords
chip row after the Similar grid on the two movie pages. keywords-9715 and networks-213 added as
new baselines (populated "superhero" / Netflix grids, confirmed by reading the screenshots).

series-51025 was **not** re-baselined and still fails against the pre-existing baseline. Reading
its diff showed the certification chip (`NR`) and an IMDb-only external-links row rendering
correctly (as expected — no keyword row since TMDB returns no keywords for this title, no network
row since sub-project B's `networks` mapping had not merged into this worktree), but the expected
Images row does not render at all, even though `GET /tv/51025/images` genuinely returns 5
backdrops. Root cause: `tmdbFetch` (`src/lib/tmdb/client.ts`) unconditionally appends
`language=en-US` to every TMDB request; TMDB's `/images` endpoints treat an explicit `language`
param as an image-language *filter* (excluding null/other-language-tagged images) rather than a
preference, and Paradise Hotel's backdrops carry no `en` language tag. Confirmed by querying TMDB
directly with and without `language=en-US`: 5 backdrops without it, 0 with it. This is a
pre-existing bug in `client.ts` (present before this sub-project, and affecting any non-English
title's `/images` calls generally, not something introduced by the new gallery feature) and is
out of scope for this visual-harness task to fix. Per this file's re-baselining rule, an
unexplained/incorrect diff is left failing rather than re-baselined: series-51025 needs a
follow-up fix to `client.ts`'s image-fetching (or a dedicated `getTvImages`/`getMovieImages`
request that omits `language`) before it can be re-baselined.

Follow-up, same program: `gallery.ts` now passes `include_image_language=en,null`
on every `/images` call, so series-51025's Images row renders and the slug is
re-baselined with the rest of the merged branch.

2026-12-05 — JustWatch credit: movies-634649 and movies-969681 re-baselined for the "Data by
JustWatch" credit now shown at the right of the public "Where to watch" heading. Against a build of
main (02a9afe) from the same fetch cache, that credit is the only change: 626 pixels in a 106x12
box per image, same image sizes, every other slug byte-identical. Against the old committed images
the two slugs also pick up live-data drift main already had (cast photos, a review, Similar and
collection cards, a keyword; 969681 now has US providers, so its manifest gains the "Where to watch"
heading). series-51025 is unchanged (no US providers). The other baselines were not touched: main's
own build already fails 48 of them (TMDB drift since September plus later UI such as the sign-in
form's extra link), which needs its own re-baseline.

## Live data drift

Several pages render TMDB list/ranking endpoints server-side on every request, with
no fixture data and no pinning. Their **content and order can legitimately change
between the moment the baseline was shot and the moment a candidate is captured**,
independent of any code change:

- **Home** (`/`) — the billboard and the "Now Playing", "Upcoming", "On The Air
  Series", "Popular Series", "Airing Today Series" rows.
- **Trending** (`/trending`, slug `trending`) — `/trending/{all,movie,tv,person}/{day,week}`
  is a live ranking by definition; both the type and the window change what it returns.
- **Any `?list=` page** driven by a live ranking: `?list=popular`, `?list=trending`,
  `?list=now_playing`, `?list=upcoming` (movies), `?list=on_the_air`,
  `?list=airing_today` (series). `top_rated` reorders far more slowly in practice
  but is not guaranteed static either.
- **`/people`** — the popular-people grid, same as any live-ranked `?list=` page.
- **"Similar"/related rows on detail pages** (`/movies/[id]`, `/series/[id]`) — the
  recommended/similar items TMDB returns for a given title can change over time.
  This row is now a Similar/Recommended tab strip whose default (and screenshotted)
  panel is Similar; when TMDB returns only one of the two lists it renders as a
  single titled grid instead, so which heading appears can itself drift.
- **Search** (`/search?q=matrix`, slug `search-matrix`) — `/search/multi` ranks
  live across movie/tv/person together; the fixed query keeps the slug stable,
  but which titles/people match and in what order can drift the same way a
  `?list=` page can.
- **The genre pages** (`/movies/genre/[id]`, `/series/genre/[id]`) — `discoverMovies`/
  `discoverTvShows` sort by a live ranking too, so the grid's contents can drift the
  same way a `?list=` page's can.
- **The keyword and network pages** (`/keywords/9715`, `/networks/213`) — also
  `discover`-backed grids, so their card content can drift the same way a `?list=`
  or genre page's can.

When a FAIL shows up on one of these pages, **read the `*.diff.png`** before doing
anything:

- If the diff is confined to card content — different posters/titles appearing in
  the grid, a rating number shifting by a decimal, items reordering or swapping
  position — that's ranking drift, not a regression. Re-baseline it in the same PR,
  and say so in the commit message (e.g. "re-baseline home/movies-popular/
  series-popular: live TMDB ranking drift, code unchanged").
- If the diff shows any change to **layout, spacing, colors, typography, the nav
  bar, the footer, or card chrome** (the card frame, badges, buttons, hover states,
  skeleton/loading UI, etc.) — even on one of the pages above — treat it as a real
  regression. Do not re-baseline; fix the code or report it.

A useful cross-check when triaging one of these pages: pages backed by a *fixed*
resource (a specific movie/series id) or a slower-moving ranking should come back
byte-identical or near-identical. If those are clean but a live-ranked list page
isn't, and the diff itself only shows different cards/ratings, that's strong
evidence for drift rather than a code-caused regression.

2026-09-15 — Discovery & Polish integration: after merging sub-projects D, A, B and
C into `program/discovery-polish`, every slug was re-baselined once from a single
production build. The four branches each re-baselined against their own starting
point, so the combined navbar (Trending, People, ⌘K) and the combined detail pages
(key crew, certification, links, networks, images, related tabs, keywords, share
button) had never been captured together. `series-51025` now renders its Images row
and network logos, fixing the entry above. The desktop navbar hides the disabled
Torrent Search entry and the ⌘K button below `lg`, because at 768px the row pushed
the search box down to its icon and clipped Sign In. List, search, trending and
genre pages also carry live TMDB ranking drift. Diff PNGs for the navbar strip and
the detail pages were read before re-baselining. Result: 60/60 PASS.

2026-09-16 — Navbar search field: the desktop field is now the search overlay's
trigger (`CommandPalette`) rather than an inline input, and the separate ⌘K button
is gone; the Ctrl/Cmd+K shortcut is unchanged and the mobile menu keeps the real
`SearchBox`. Behavior check 17 was rewritten accordingly: it asserts there is no
`#search-desktop` input, opens the overlay, types into `#command-palette-input`
and follows the "Search all results" row to `/search?q=matrix`. Every slug was
re-baselined from one build; the navbar region differs on all `sm`-and-up shots
(the ⌘K button is gone and the field is a touch wider), and list/genre/trending
pages also carry live TMDB drift. Result: 60/60 PASS.

## Share image

`node scripts/visual/share-image.mjs` (from the repository root; no server) draws
`public/share.png`, the home page's 1200x630 link-preview image: the wave mark read from
`src/app/icon.svg` over the name "Watch Wave" on the dark page colour, with no tagline, so one
file serves both languages. It is not a regression check and nothing runs it automatically: run
it when the mark, the name or the page colour changes, look at the file and commit it. The name
is set in the system UI font of the machine that runs it (the committed file was drawn on
macOS), so a run elsewhere changes the typeface. `src/lib/metadata.test.ts` reads the committed
file's real size against `SHARE_IMAGE_SIZE` and fails past 150 KB; behavior check 73 reads the
tags and the served file.

## Signed-in checks

`npm run visual:signed-in -- [baseUrl=http://localhost:3100]` seeds a test user, signs in
through the real `/auth` form and runs every `scripts/visual/signed-in/*.mjs` (filename
order) on one shared 1440x900 page. It exits 1 if sign-in fails, a check fails, or no
check files exist.

- **Seed.** `seed-e2e-user.mjs` refuses to run unless all three hold (`seedAllowed` in
  `seed-guard.mjs`): `.env` has `NEON_BRANCH=your-library-dev`, `NEON_DEV_ENDPOINT` (the dev
  branch's non-secret `ep-…` id) is set, and the hostnames of `DATABASE_URL` and
  `DATABASE_URL_UNPOOLED` match that endpoint, so a known-password user can never be created in production. It writes a random email
  and password to the gitignored `.env.e2e` (mode 0600, once per checkout) and upserts the
  user ("E2E Tester"). It never prints the credentials, and neither does the runner: a
  failed sign-in reports a fixed `sign-in failed`.
- **Module contract.** `export default async function ({ page, base, test })`. Call
  `test(name, fn)` or `test(name, { width, height }, fn)`; `fn(page)` gets the shared signed-in
  page (viewport reset to 1440x900 unless given) and may return a detail string. A throw is a FAIL;
  console errors fail a check, as in `behavior.mjs`. A check that needs a signed-out session opens its own
  context via `page.context().browser().newContext()`.
- **Hero heart on a cached page.** `signed-in/watchlist.mjs` W8 opens `/movies/680` (a title no
  other module touches; the page is ISR-cached and carries no user state), expects the empty heart
  once the session-gated reads have landed, clicks it and waits for the `toggleFavorite` POST,
  reloads and expects it filled from `getTitleState()`, finds the title on `/favorites`, then removes
  it and reloads again. A `finally` removes the favorite if a step failed midway.
- **Account deletion.** `signed-in/account.mjs` fills "Current password" in the delete dialog: an
  account with a password cannot delete without it, and the button stays disabled until both
  fields are filled.
- **Home rows, Rated tab and hero layout.** `signed-in/home.mjs` checks the two "Because you liked"
  rows, their order, that a rated title leaves its row, home overflow at 390/768/1440 and the Rated
  tab; it writes its own `Rating` rows through Prisma (guarded by `seedAllowed`, dev branch only)
  and removes them again in a `finally`. `signed-in/hero-layout.mjs` rates each detail page 10 (the
  widest control state), checks that the hero buttons, Share, the heart and the title text never
  overlap or leave the viewport at 390/768/1440, and clears the ratings afterwards.
  It waits for the custom-lists trigger too, so that button is in the measured row.
  It also follows Brad Pitt (`/people/287`; "Following" is the wider label) and checks, at the same
  three widths, that the Follow button sits in the `<h1>`'s row without overlapping the name or the
  photo, stays inside the viewport, adds no horizontal overflow and, when inline, leaves the row exactly
  as tall as the `<h1>`; it unfollows again afterwards. Each of those steps is its own check, so a
  failure there cannot skip the detail-page checks.
- **Upcoming episodes.** `signed-in/upcoming.mjs` is read-only: it opens the avatar menu, checks the
  "Upcoming" entry reaches `/upcoming` without a full page load, then checks the page shows either
  sections ("Recently aired", "This week", "Later", in that order) or the empty state, never both, and
  that every row links to an episode page. Air dates are live TMDB data, so it asserts structure only.
- **Following.** `signed-in/following.mjs` follows Brad Pitt from his hero (starting from "not
  following" if an aborted run left a follow behind) and checks it survives a reload, that the avatar
  menu's "Following" entry reaches `/following` without a full page load, that the page shows either
  feed sections ("Recently released", then "Coming soon") or the empty line, never both, every row
  linking to `/movies/<id>` or `/series/<id>`, and that he is listed under "People you follow (N)";
  unfollowing from the list keeps his row (now "Follow") until a reload removes it. A `finally`
  unfollows him whatever failed. Feed titles are live TMDB data, so it asserts structure only.
  `behavior.mjs` check 45 covers the signed-out side: `/following` is a 307 to `/auth`, and the person
  hero has no Follow control, its `<h1>` alone in its row.
- **Calendar feed.** `signed-in/calendar.mjs` turns "Subscribe in your calendar" on at `/upcoming`
  (turning it off first if an aborted run left it on), fetches the link with no session and checks 200,
  `text/calendar`, `BEGIN:VCALENDAR` to `END:VCALENDAR`, no line over 75 octets, `no-store`, `noindex`,
  `no-referrer` and that the owner's name is not in the file; the matching `webcal://` link; that the link
  survives a reload; that "Reset link" gives a new link and the old one is a 404; and that turning it off
  (after a Cancel that keeps it) makes the link a 404 and stays off after a reload. It never prints the
  link, writes only through the UI and turns the feed off in a `finally`. It needs migration
  `20261211120000_calendar_feed`. `behavior.mjs` checks 52 (malformed tokens, no query) and 52b (an unknown
  token; needs the same migration, or the route answers 503) are the signed-out half.
- **Public profile.** `signed-in/public-profile.mjs` turns "Share a public profile" on at
  `/profiles#public-profile` (turning it off first if an aborted run left it on), opens the link in a fresh
  signed-out context and checks 200, `noindex`, `no-referrer`, an `<h1>` starting "Picks by" with the name in
  a `<bdi>`, no owner note, no `@` in the page text, and either four `data-stat` tiles or "Nothing here
  yet."; that the link survives a reload; that the owner, signed in, sees the note linking to
  `/profiles#public-profile`; and that turning it off (after a Cancel that keeps it) makes the link a 404 and
  stays off after a reload. It never prints the link, writes only through the UI and turns the profile off
  in a `finally`. It needs migration `20261215120000_public_profile`. `behavior.mjs` checks 61 (malformed
  tokens, no query) and 61b (an unknown token; needs the same migration, or the page answers 500) are the
  signed-out half.
- **Preferences.** `signed-in/preferences.mjs` saves a language, a start page, one movie genre (Action) and
  "Hide spoilers" on `/profiles#preferences` through the real HeroUI controls, reloads and reads them back
  (and the stored row); then expects the home page's "Movies from your favorite genres" row with 4 cards
  and no series row; then, on `/series/1399/season/1` (left unwatched by `episodes.mjs`; it marks nothing),
  that an episode's still is blurred and its overview `display: none` until "Show", which reveals that card
  only; then turns the switch off and expects no gate. Last, the new-episode email: it turns "Email me when
  a new episode airs" on, saves and reloads; signs the unsubscribe link itself (the HMAC of
  `src/lib/unsubscribeLink.ts`, with `NEXTAUTH_SECRET` from `.env`; never printed) and opens it in a second,
  signed-out browser context, where opening it and opening a forged copy must leave the stored row alone
  and only the "Stop these emails" button turns that one column off; back in the first tab, whose form was
  loaded before that and still shows the switch on, it changes the start page and saves, and the stored
  row must keep the email off (the form sends that switch only when the user moved it) while the switch
  on screen turns off; then it clears the user's
  `emailVerified` through Prisma, expects the switch disabled with its reason and the "Resend verification
  email" button on the page, and puts the date back in a `finally` (the seed sets it on every run too). No
  email is sent. It makes no sign-in. It deletes the user's
  `UserPreferences` row through Prisma before it starts and in a `finally` (guarded by `seedAllowed`, dev
  branch only). It needs migrations `20261212120000_user_preferences` and `20261227130000_new_episode_email`.
  `behavior.mjs` check 60 is the signed-out half (`/welcome` is a 307 to `/auth`).
- **Notes.** `signed-in/notes.mjs` adds a note to `/movies/13` (used by no other module; a note left by an
  aborted run is deleted first) after a save it answers with a 500 itself, checking the text is kept, also
  after following a link and going Back; then
  that it reloads as plain text, the 2000-character refusal, the editor at 390px, the avatar menu's "Notes"
  entry, `/notes` search (case-insensitive, `%` and `_` literal, no match, clear, a page past the end), a
  conflict (with the editor open and text typed, a second tab of the same session, `page.context().newPage()`,
  saves a newer note; Save in the first tab is then refused with the text kept, the other tab's note shown,
  the focus moved to the message and no "Could not save" toast beside it, Enter there sends nothing, and Tab
  then Enter on "Save mine anyway" stores it, checked after a reload), five saves in a row in one tab with no
  reload between them (edit, edit, delete, add, edit: each sends the version the one before it answered, so
  one refused means that answer is not what the database stored) and
  Delete note. It writes only through the UI and deletes the note in a `finally`. It needs migration
  `20261207120000_title_notes`. `behavior.mjs` check 50 is the signed-out half and reads no rows.
- **Custom lists.** `signed-in/lists.mjs` creates a list named `e2e list <timestamp>` from the movie
  hero's "Add to list" popover, then checks persistence, the `/lists` card and `/lists/[id]`, a page
  past the end redirecting to the last page, rename, a case-only duplicate name being refused, hero
  uncheck/check, the list page's Remove, the popover at 390px, real 404s for unknown and malformed ids,
  and Delete list. Every action click is preceded by an armed `waitForResponse` for its server-action
  POST; a `finally` deletes every list whose name starts with `e2e list ` (case-insensitive).
  Sharing: it turns "Share with a link" on, opens the link in a fresh (signed-out) context and checks
  200, the `<h1>` and `<title>`, the movie card, `noindex` (meta and `X-Robots-Tag`), `no-referrer`, no
  library controls, no "Edit list", and neither the owner's name (read from `/profiles`) nor the list id
  anywhere in the response; the owner's "Edit list" link and the `/lists` "Shared" chip; off through
  the "Stop sharing?" dialog makes the link a 404; on again gives a different link while the old one
  stays a 404; after Delete list the last link is a 404 too. `behavior.mjs` checks 41 and 42 cover the
  signed-out 404s that need no rows: 41 (malformed tokens, no query; their `noindex`/`no-referrer`
  headers; `/lists` still 307) and 42 (an unknown well-formed token, which reads `shareToken`, so the
  server's database must have migration `20261204120000_list_share_token`, or the page answers 500).
- **Find in your library.** `signed-in/library-find.mjs` seeds three titles marked `e2e-find` in the
  watchlist, ratings, favorites and one list, then checks search on Enter (focus kept), type, sort (A to Z;
  both rating orders), clear, reset, literal `%`/`_`/`\`, "No titles match.", the past-the-end redirect, that
  switching tabs drops the filters, and 390px. Its last two tests cover finding a title in either language
  (the only place in the harness that opens `/ar` pages): a row stored in English is found by TMDB's Arabic
  title on `/ar/watchlist` (Watchlist and Rated), `/ar/favorites`, `/ar/lists/[id]` and `/ar/notes`, and from
  the English watchlist; a row stored in Arabic (movie `8202`) is found by its English title, "Æon Flux",
  which also puts it first under "Title A to Z". That last order is the harness's check of the ICU collation:
  by bytes "Æ" comes last, and the three seeded titles no longer tell the two apart, because once a grid has
  shown them they order by TMDB's names (capitals), not by the stored "breaking bad". The names it seeds in
  the global `TitleName` table are the titles the page itself shows (read from the cards), because the grids
  store those same names after each response (a paginated page under "Title A to Z" stores none, because its
  names are the keys it is ordered by; `/favorites`, which has no pages, still does; no step here checks
  either, unit tests do); it needs migration `20261227120000_title_names` on the
  server's database. It writes through Prisma (guarded by `seedAllowed`, like `home.mjs`) and deletes exactly
  those rows, and those four titles' `TitleName` rows, before and after.
- **Pick for me.** `signed-in/pick.mjs` puts movies `634649` and `969681` on the Watchlist from their heroes, reaches
  `/pick` from the Watchlist tab and the avatar menu, and checks that "Pick another" changes the title every time
  with no server action, keeps focus and announces the title; that Back from "View details" shows the same title;
  the real Type select, the no-match state and its reset; no overflow at 390px; and that "Mark as watched" leaves the
  title on screen until the next pick, then drops it. A `finally` clears both movies. `behavior.mjs` check 49 is the
  signed-out side: `/pick` is a 307 to `/auth`.
- **History.** `signed-in/history.mjs` has two halves. First it marks `/movies/11` (used by no other module)
  watched from its hero and expects it as an entry of today's (UTC) day on `/history`, under an absolute date
  heading, with the days in descending order; it filters with the year select, checks a page past the end
  redirects and keeps the year, follows the `/stats` link and the avatar menu's "History" item, and puts the
  movie back to unwatched in a `finally`. Then, to run the page's raw SQL on real rows, it seeds through Prisma
  (guarded by `seedAllowed`, dev branch only, like `home.mjs`) two watched movies (`15`, `16`) one second apart
  across midnight UTC in March 2003 and episodes of shows `60059` and `1668` (a three-episode run, a single
  episode, a two-episode gap), and checks `/history?year=2003` renders exactly those two days, in order, with
  the rows in time order and the labels "S1 E1-E3", "S2 E5" and "2 episodes"; that 2004 is empty; and that the
  year select reaches 2003. It deletes exactly those rows in a `finally`. Days carry `data-history-day`, rows
  `data-history-entry`.
- **Stats.** `signed-in/stats.mjs` reads `/stats` (this year), marks the movie hero watched and rates it
  7, then expects the movies tile up by one, a non-zero hours tile (it streams in after the TMDB pass)
  and the rating-7 bin up by one; it switches the year select to "All time", and follows the Account
  page's "See your stats" link and the avatar menu's "Stats" item. Tiles carry `data-stat`/`data-value`;
  a rating bin carries `data-rating-bin`/`data-count` whether it renders as the chart's screen-reader
  table or, below 3 ratings, as a visible list. It writes only through the hero controls and puts the
  movie back to unwatched and unrated in a `finally`.
- **Where to watch.** `signed-in/where-to-watch.mjs` (filename order puts it last) drives the real
  HeroUI Autocompletes on `/profiles#where-to-watch` (the RTL tests stub them): the form starts empty,
  it chooses "United Kingdom" and "Netflix", saves with "Save country and services" (never plain
  "Save", which `account.mjs` clicks for the name) and checks both survive a reload. Then
  `/movies/634649` reads "Country: United Kingdom" with exactly one of a "Yours" row, "Not on your
  services." or the no-data line; the genre page's "On my services" switch goes to `?services=mine`
  (no `page`) and back to the bare URL, and a fresh signed-out context on that link sees the bare page;
  it adds the movie to the watchlist from the hero and expects the Watchlist switch's summary line plus
  either badged cards or "None of your watchlist titles are on your services."; finally "Clear" brings
  back "Choose your services" and "Country: United States · Set your country". TMDB availability
  changes daily, so it asserts structure only. A `finally` clears the settings and removes the
  watchlist row it added; `seed-e2e-user.mjs` also resets both columns. `behavior.mjs` check 46 is the
  signed-out half, with no rows: `/movies/genre/28?services=mine` answers 200 with the bare page's
  first card, no `[data-filter="services"]`, switch, settings link or "Reset filters", and
  `/movies/634649`'s providers section still shows the US logos with no "Country:" line. The module
  needs migration `20261205130000_watch_preferences` on the server's database (every session lookup
  reads the new `User` columns); check 46 does not, because signed out nothing reads them.
- **Import and export.** `signed-in/import-export.mjs` (after `home.mjs`, before `lists.mjs`) checks `GET
  /api/export` (200, a `private, no-store`, `nosniff` JSON attachment named `watch-wave-<date>.json`,
  version 1 with every section), follows the account page's "Your data" link to `/import` without a full
  page load, chooses the three CSVs in `scripts/visual/fixtures/import/` (`imdb-ratings.csv`, Letterboxd
  `ratings.csv` and `watchlist.csv`) with the real file input, and checks their kinds, counts and the real
  "Import as" Select default. Import must take 3 action POSTs and end at Imported 5, Not found 2 (an id
  TMDB doesn't know, and a quoted name with no match), Skipped 2 (a TV episode, an unreadable row), with
  focus on the summary; the not-imported CSV must start with the BOM and the header and quote the
  `"""Nonexistent"" Film, Part 2"` row. Then Heat carries the "Your rating: 8 out of 10" badge on the
  Rated tab, Watched holds the rated titles, Watchlist the list; the same files again give Already 5; a Trakt JSON
  file (`trakt-watchlist.json`: one entry by TMDB id, one by IMDb id, one series without ids) shows as
  "Trakt watchlist", 2 titles and 1 skipped, and imports nothing new (Already 2, Skipped 1); and
  "Download your data" on `/profiles` saves a file whose Heat rating has the fixture's
  `2019-05-01T12:00:00.000Z`. The summary tiles carry `data-import-count`/`data-value`. Its titles (Heat,
  The Wire, Crouching Tiger, Spirited Away, Parasite) are used by no other module; it deletes their
  `Rating` and `WatchStatus` rows through Prisma before and after (guarded by `seedAllowed`, like
  `home.mjs`). A run spends 2 exports and 6 import batches, far inside both hourly throttles.
  `behavior.mjs` check 47 covers the signed-out side: `/import` is a 307 to `/auth`, and `/api/export` a
  401 JSON `{ "error": "unauthenticated" }`, `no-store`, with no `Content-Disposition`.
