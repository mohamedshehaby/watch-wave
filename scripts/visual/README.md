# Visual regression harness

Playwright-based pixel/behavior regression harness for watch-wave. Captures full-page
screenshots at three viewports (390/768/1440) for 18 pages, diffs them against a
committed baseline, and runs scripted interaction/navigation checks in a real browser.

The two detail pages (`/movies/[id]`, `/series/[id]`) are shot against fixed TMDB ids
(`969681` for movies, `51025` for series), hardcoded as `MOVIE_DETAIL_ID` /
`SERIES_DETAIL_ID` in `shoot.mjs`, rather than whatever a live "popular" list ranks
first. This keeps the `movies-969681-*` / `series-51025-*` slugs — and thus the
committed baseline filenames — stable across runs. If the fixed page ever stops
returning HTTP 200 (e.g. TMDB removes the title), `shoot.mjs` falls back to the
original click-through discovery from `/movies?list=popular` / `/series?list=popular`
and logs which path it used.

The person detail page (`/people/[id]`) is shot against a fixed TMDB person id
(`287`, slug `people-287`) for the same reason — a stable, committed baseline
filename independent of any list ranking.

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

   This runs `behavior.mjs` (24 interaction checks in this worktree: nav dropdown,
   mobile menu, pagination, video dialog, auth validation/toggle, focus/tab order, a
   cast card client-side navigation from a movie page to `/people/[id]`, the person
   page's filmography expand/navigate, a season picker client-side navigation to
   `/series/[id]/season/[n]`, an episode page's guest stars row plus
   next/previous navigation, a genre chip on a movie page navigating client-side to
   its genre page, genre page pagination advancing to page=2 with a different
   first card, watch providers rendering plus expanding a review, the "Part of"
   collection link scrolling to the collection grid, the navbar search box's
   client-side navigation to `/search` with tabs/cards, the People tab's
   pagination, the signed-out favorite heart opening the auth modal without
   navigating, the favorite heart's initial unpressed state/aria-label, a keyword
   chip navigating client-side to its keyword page, keyword-page pagination, the
   image lightbox opening/stepping/closing, and the network page's header and grid.
   Checks are numbered 1-20 plus 29-32 in this worktree; the shared brief reserves
   21-24 and 25-28 for two sibling sub-projects, so the running total on the
   integration branch will be higher once those merge) followed by `spa-nav.mjs`
   (5 checks that internal links navigate client-side, without a full document
   reload).

   Note: `npm run visual:behavior` chains `behavior.mjs && spa-nav.mjs` in one npm
   script, so a `--` arg after it is appended by npm to the end of that whole
   chained command line and only reaches `spa-nav.mjs`, not `behavior.mjs`.
   Against a non-default port, run `node scripts/visual/behavior.mjs <baseUrl>`
   directly instead (as done for this run, against `http://localhost:3104`).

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

## Live data drift

Several pages render TMDB list/ranking endpoints server-side on every request, with
no fixture data and no pinning. Their **content and order can legitimately change
between the moment the baseline was shot and the moment a candidate is captured**,
independent of any code change:

- **Home** (`/`) — the billboard and the "Now Playing", "Upcoming", "On The Air
  Series", "Popular Series", "Airing Today Series" rows.
- **Any `?list=` page** driven by a live ranking: `?list=popular`, `?list=trending`,
  `?list=now_playing`, `?list=upcoming` (movies), `?list=on_the_air`,
  `?list=airing_today` (series). `top_rated` reorders far more slowly in practice
  but is not guaranteed static either.
- **"Similar"/related rows on detail pages** (`/movies/[id]`, `/series/[id]`) — the
  recommended/similar items TMDB returns for a given title can change over time.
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
