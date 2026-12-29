# Arabic version (RTL): design and translation fan-out

Date: 2026-12-11. Branch: `feat/i18n-foundation`. Status: foundation built on this branch; the translation packages in section 9 are not started.

The site is English-only. This adds a full Arabic version, right-to-left, translated by us. English must not change: same URLs, same status codes, same signed-out pixels (one intended exception: the language link in the navbar).

Everything marked **verified** was checked against a production build of this branch or against the docs shipped in `node_modules` (Next 16.3.4, next-intl 4.17.2, HeroUI 3.2.x). Anything else says so.

## 1. Decisions at a glance

| Topic | Decision |
| --- | --- |
| Library | `next-intl` 4 (ICU messages; Arabic has six plural forms) |
| URLs | English unprefixed (`/movies/13`), Arabic under `/ar` (`/ar/movies/13`). `localePrefix: "as-needed"`, default `en` |
| Locale source | The URL only. No `Accept-Language` redirect, no cookie |
| Routing mechanism | `src/app/[locale]/` + two rewrites in `next.config.js`. **No `proxy.ts`** (Next 16's name for middleware) |
| Locale on the server | `next/root-params` (`locale()`), wrapped by `requestLocale()` in `src/i18n/server.ts` |
| Not localized | `/api/*`, `/cal/*`, `sitemap.xml`, `robots.txt`, static files |
| Navigation | `paths.*` stays locale-free. Three thin layers add the prefix (section 4) |
| `<html>` | `lang="ar" dir="rtl"` under `/ar`; English renders `lang="en"` and no `dir`, byte-for-byte as before |
| Font | IBM Plex Sans Arabic through `next/font`, used only by `ar`, not preloaded |
| HeroUI / React Aria | `I18nProvider` with the page's locale in both languages; `RouterProvider.useHref` localizes HeroUI hrefs |
| TMDB | `language=ar-SA` under `/ar`, decided inside `tmdbFetch`; one bounded English fallback for empty required text |
| Digits | Latin digits in Arabic (`ar-u-nu-latn` for every `Intl.*` call) |
| Messages | `messages/{en,ar}/<namespace>.json`, one namespace per work package, plus the foundation's `common` (sent to the browser) and `shared` (server only). The browser gets `common` and each namespace's `client` section (3.1) |
| Server actions | Return codes, never sentences; the client translates. One that needs the language takes it as an argument, validated by `toLocale` (section 3) |
| Release | `ARABIC_RELEASED` in `src/i18n/release.ts`, off until the packages land (10.1) |
| Switcher | One link in the navbar to the same page in the other language, a full page load |

## 2. Routing

### 2.1 Approaches considered

**A. next-intl's proxy (`src/proxy.ts`, `createMiddleware(routing)`).** The documented default. It rewrites `/movies/13` to `/en/movies/13`, sets a header the server reads the locale from, and can negotiate a locale from a cookie or `Accept-Language`. Rejected: it puts a function in front of every page request, adds response headers to English pages (`Link` alternates, optionally `Set-Cookie`), and its one extra ability (negotiation) is something we decided against. The repo's rule so far is "no middleware".

**B. Two root layouts (`(en)` and `ar/`) with re-exported pages.** No rewrite at all, but about 40 page, `error.tsx` and `loading.tsx` files would each need a twin, and every later route would have to be added twice. Rejected.

**C. `[locale]` segment + `next.config.js` rewrites + `next/root-params`.** Chosen. Routing is static configuration, there is no code in the request path, and an English response has exactly the headers it had (**verified**: status, `Location`, `Cache-Control`, `Vary`, `Referrer-Policy`, `X-Robots-Tag` and `<html>` tag compared for 30 URLs against a build of `main`; only CSS chunk hashes differ).

If cookie- or header-based negotiation is ever wanted, add `src/proxy.ts` with `createMiddleware(routing)`; `src/i18n/routing.ts` already holds the config it needs, and the rewrites can then be deleted.

### 2.2 How it works

- Every page, layout, `error.tsx`, `loading.tsx` moved (with `git mv`) from `src/app/` to `src/app/[locale]/`. Still at `src/app/`: `api/`, `sitemap.ts`, `robots.ts`, `favicon.ico`, `globals.css`, `paths.ts`.
- `next.config.js` `rewrites().beforeFiles`: `/` goes to `/en`, and any path that does not start with `en/`, `ar/`, `api/`, `cal/`, `_next/` and contains no dot goes to `/en/<path>`. A new unlocalized top-level route (like `/cal`) must be added to that exclusion **and** to `UNLOCALIZED` in `src/i18n/href.ts`.
- `redirects()`: `/en` and `/en/...` answer 308 to the unprefixed URL, so English has one URL per page.
- `headers()` match the requested URL, so the token pages have a second set of rules for `/ar/auth/reset`, `/ar/auth/verify`, `/ar/l/:token`.
- `[locale]/layout.tsx` is the root layout. `generateStaticParams` returns both locales, so `/auth` and `/auth/forgot` stay prerendered (now once per locale).
- `[locale]/[...rest]/page.tsx` calls `notFound()`, so an unmatched URL in either language renders `[locale]/not-found.tsx` inside the layout (navbar included, as before). `not-found.tsx` is a copy of Next's built-in 404 so English looks the same.
- Anything other than `en` or `ar` in the first segment never reaches `[locale]`: `/de/x` is rewritten to `/en/de/x`, which is the catch-all, a 404.

### 2.3 Status codes (the `loading.tsx` rule is unchanged)

**Verified** on the production build:

| URL | Answer |
| --- | --- |
| `/`, `/movies/13` | 200, `<html lang="en" class="dark">` |
| `/movies/999999999`, `/l/abc` | 404 |
| `/lists`, `/pick`, `/notes`, `/stats`, `/following`, `/import`, `/profiles` signed out | 307, `Location: /auth` |
| `/watchlist`, `/favorites`, `/upcoming` signed out | 200 then client redirect (they have a `loading.tsx`; as on `main`) |
| `/ar`, `/ar/movies/13` | 200, `<html lang="ar" dir="rtl" class="dark">` |
| `/ar/movies/999999999`, `/ar/nope`, `/ar/api/search` | 404 |
| `/ar/lists` signed out | 307, `Location: /ar/auth` |
| `/en/movies/13` | 308 to `/movies/13` |

One difference from `main`, accepted: a URL that matches no route at all (`/nope`) is still a 404, but its HTML is now the client-rendered not-found shell (what `/movies/999999999` has always returned) instead of a server-rendered one. It has to go through the catch-all page to get a localized 404 inside the layout.

The rule "no `loading.tsx` on a route that can 404" applies to `src/app/[locale]/...` exactly as before.

## 3. Locale on the server and the client

- **Server Components**: `await requestLocale()` (`src/i18n/server.ts`), or next-intl's `getLocale()` / `getTranslations()`, which resolve through `src/i18n/request.ts` to the same value. It reads the `[locale]` root param, so it works in any Server Component without props, including on client-side navigations.
- **Server actions and route handlers have no locale.** Next throws when root params are read there; `requestLocale()` catches that and answers `en` (the catch is bare on purpose: Next documents the throw, not an error type; the cost is that any other failure there also reads as English). This is deliberate: actions return codes (section 8), and TMDB calls made by actions (import, where-to-watch) stay English, which also keeps what they store consistent.
- **The one supported way for an action or handler to know the visitor's language: the client tells it, and `toLocale` validates it.** The Client Component passes `useLocale()` as an explicit argument (an action), as `?locale=` (a route handler), or, for a form action handed straight to `useActionState` so the form still posts before hydration, as a hidden `locale` field the action reads with `toLocale(formData.get("locale"))` (`ForgotPasswordForm` and `requestPasswordReset`); the server runs it through `toLocale(value)` (`src/i18n/href.ts`), which returns a `Locale` and turns anything else a client can send into `en`. From there: `localizeHref(path, locale)` for a link, `getTranslations({ locale, namespace })` for text (an explicit locale wins over the request's in `src/i18n/request.ts`), `tmdbLanguage(locale)` as `params.language` for TMDB. Never read a cookie, a header or `Accept-Language` for this. Built twice as the pattern to copy: `resendVerification(locale)` (`VerifyEmailBanner` passes `useLocale()`; the email's link opens `/ar/auth/verify`) and `GET /api/search?locale=ar` (the palette adds it for any language but English, so the English request URL is unchanged). `redirect(await localized(…))` inside an action passes lint but resolves to English: an action that must redirect takes the locale the same way and calls `redirect(localizeHref(href, toLocale(locale)))` with an eslint-disable line saying why.
- **Client Components**: `useLocale()` and `useTranslations()` from `next-intl`.
- `setRequestLocale(locale)` is called in the root layout. Pages do not need it unless they are meant to be prerendered and use next-intl (only `/auth` and `/auth/forgot` are static today; the auth package must add it to those two pages).

### 3.1 Which messages reach the browser

The root layout's `NextIntlClientProvider` gets `clientMessages(messages[locale])` (`src/i18n/messages.ts`): **all of `common`, and the `client` section of every other namespace**. Everything else (the `shared` namespace, page text, headings, empty states, metadata) stays on the server and is read with `getTranslations`.

So the rule for code is mechanical:

- A Server Component reads any message: `await getTranslations("library.page")`. This is the default; put a string here unless a Client Component needs it.
- Code that reaches the browser (a `"use client"` file, or anything one imports) may only call `useTranslations("common…")` or `useTranslations("<namespace>.client…")`, with a literal namespace. `src/i18n/clientNamespaces.test.ts` walks the import graph from every `"use client"` file and fails on anything else, because the mistake would otherwise compile, render on the server and show a missing-message error only after hydration.
- `error.tsx` files are Client Components, so their strings live under `<namespace>.client`.

Why sections and not a provider per route with `pick`ed namespaces (the first plan): client components cross package lines everywhere (`FavoriteButton` inside every `MediaCard`, the three hero controls on both detail pages, `StatusControls` inside `/pick`'s card, `LibraryToolbar` on `/favorites` and `/lists/[id]`). With per-route providers each page would have to list the namespaces of every other package's widget it renders, twelve builders would have to agree on those lists while working in parallel, and a miss shows only signed in, after hydration. One always-on `client` section per namespace has no such wiring. The cost is that every page carries every package's client strings; the server-only majority is not sent.

Measured on the production build, English `/` (HTML document, uncompressed): 163,753 bytes before, 163,497 after (the difference is the hidden language link, not the messages). The message payload inside it: 1,499 bytes before (the whole catalogue was `common`); now the catalogue is 3,470 bytes and 2,174 are sent (`shared`, 1,135 bytes, stays on the server). Arabic: 4,502 in the catalogue, 3,036 sent. Estimate with all packages in: about 1,000 strings, of which roughly half are read by client code, so about 25 KB English / 35 KB Arabic uncompressed per document instead of 50 to 80 KB. Measure again when the packages have landed. Upgrade path if it matters: a namespace whose client strings are used on one route only (`import.client` is the big one) can move to a nested provider that merges into the parent's messages (`IntlProvider` inherits everything but `messages`, so the nested one must pass `{ ...useMessages(), ...extra }`).

## 4. Navigation

`src/app/paths.ts` is unchanged and stays the only href builder. It returns locale-free hrefs. The prefix is added in exactly these places:

| Where | How |
| --- | --- |
| `next/link`, `useRouter`, `usePathname` | Import `Link`, `useRouter`, `usePathname` from `@/i18n/navigation` (next-intl's `createNavigation`). Done for all 36 + 33 + 1 existing call sites. ESLint (`no-restricted-imports`) fails on a new `next/link` import or `useRouter`/`usePathname` from `next/navigation` |
| HeroUI `Link`, `Dropdown.Item href`, anything React Aria | `AriaRouterProvider`: `navigate` and `useHref` both go through `localizeHref` |
| Server `redirect()` | `redirect(await localized(paths.auth()))` (`localized` from `@/i18n/server`). Keeps Next's own `redirect`, so `never` narrowing still works. Done for all 17 call sites; ESLint (`no-restricted-syntax`) fails on a `redirect(` whose argument is not awaited |
| `window.location.assign`, `signOut({ callbackUrl })`, `signIn(provider, { callbackUrl })` | `localizeHref(paths.home(), locale)` with `useLocale()` (or `document.documentElement.lang` outside a component). ESLint (`no-restricted-syntax`) fails on `location.assign(paths.*())` / `location.replace(paths.*())` with a bare `paths` call |
| A raw `<a href>` to a page (a full load on purpose, a new tab) | Prefer `Link` from `@/i18n/navigation` (it takes `target="_blank"`). When it must be a plain anchor: `href={localizeHref(paths.x(), locale)}`, or in an async Server Component `const href = await localized(paths.x())`. ESLint (`no-restricted-syntax`) fails on `<a href={paths.*()}>`. Fixed: the sign-in link in `TitleNote`, "Try again" in `FollowFeed` |
| Routes outside the locale segment (`/api/*`, `/cal/*`) | A plain `<a>` or `fetch`, never next-intl's `Link` or `router.push`: those do not know `UNLOCALIZED` and would prefix `/ar` |
| A redirect inside a server action | Section 3: the action takes the locale as an argument. `localized()` resolves to English there |

`localizeHref(href, locale)` (`src/i18n/href.ts`, pure, unit-tested) is the one rule: English, external URLs, fragments, `/api/*` and `/cal/*` come back unchanged; otherwise `/ar` is prepended once (it is idempotent).

`usePathname()` from `@/i18n/navigation` returns the path **without** `/ar`. Relative pushes such as `router.push("?page=2")` (`Pagination`) pass through untouched.

### 4.1 Language switcher

`src/components/LanguageSwitcher.tsx`: one anchor, "العربية" on English pages and "English" on Arabic pages, each with `lang` and `hrefLang` so a screen reader pronounces it correctly. It links to the same path in the other locale and appends the current query string and fragment on click (the server only knows the path). It is a full page load on purpose: `<html lang dir>`, the font, React Aria's locale, the React Query cache and every TMDB-backed section change together.

It sits in the desktop bar (from `sm` up, before the avatar) and at the end of the mobile menu.

**Signed-out pixels it changes (intended):** every baseline at 768 and 1440 wide (the navbar is on every page). The 390 baselines do not change, because the link is inside the closed mobile menu. `manifest.json`'s `linkCount` rises by 1 per page.

### 4.2 Auth redirects

Signed-out redirects go to `/ar/auth` under `/ar` (verified). After signing in, signing up, signing out or deleting the account, the visitor lands on the home page of the language they were using.

Known limit: NextAuth's own `pages.signIn` (`authOptions.ts`) is `/auth`, so a redirect that NextAuth itself issues (an OAuth error, `/api/auth/signin`) lands on the English auth page. The `/api/auth/*` routes are not localized. Accepted.

### 4.3 Shared lists

`/l/[token]` is a page, so `/ar/l/<token>` works and carries the same no-referrer and noindex headers. The owner's "Copy link" should copy the link in the owner's current language (`localizeHref(paths.sharedList(token), locale)`); that line is in the lists package.

### 4.4 Emails (link built for one; text is the auth package's)

`src/lib/authEmails.ts` builds links with `siteUrl()` + `localizeHref(path, locale)`. Built: `resendVerification(locale)` validates with `toLocale`, reads it before `after()` and passes it to `sendVerificationEmail(userId, email, ip, locale)`, so the link opens the Arabic page. Its signature is frozen (the account package calls it). The auth package does the same for `requestPasswordReset` and `createAccount` (both are called only from its own forms, so adding the argument stays inside the package; `requestPasswordReset` reads it from a hidden `locale` form field instead of an argument, so `ForgotPasswordForm` hands `useActionState` the server action itself and still posts before hydration) and translates subject and body with `getTranslations({ locale, namespace: "auth.emails" })`. Until then the text of every email is English.

## 5. TMDB

- `tmdbFetch` sends `language=ar-SA` when the page being rendered is Arabic (`tmdbLanguage(await requestLocale())`), `en-US` otherwise. No call site changes. The language is in the URL, so the 24h data cache keeps one entry per locale.
- A caller can override with `params.language` (it is spread after the default). `/api/search` does this (built): the command palette sends `&locale=ar`, the handler validates it with `toLocale` and passes it to `searchMulti(query, page, locale)`, which also asks for the genre names in that language (`getMovieGenreMap(language)`).
- **Endpoints where `language` is a filter, not a preference.** On these TMDB returns only items tagged with that language, so `ar-SA` alone empties the section:
  - `/images`: every call keeps `include_image_language: "en,null"`.
  - `/movie/{id}/videos`, `/tv/{id}/videos`: a non-English page adds `include_video_language: "<locale>,en,null"` (`videoParams()` in `src/lib/tmdb/videos.ts`); the English request is unchanged. Seasons and episodes fetch no videos.
  - `/movie/{id}/reviews`, `/tv/{id}/reviews`: always `language: "en-US"`. Reviews are user text, nearly all English, shown with `dir="auto"`.
  - Measured before the fix: `/ar/movies/13` had 0 trailers and no Reviews section; after it, 5 trailers and the section, like the English page. A new TMDB list endpoint used on an Arabic page should be checked the same way.

### 5.1 Empty Arabic text: one bounded fallback

For a title with no Arabic translation TMDB returns the English or original **title**, but an **empty** `overview`, `tagline` or `biography`.

Rule: only *required long text on a page that is about that one thing* falls back, with at most one extra request per page view:

| Fetch | Fields | Extra request |
| --- | --- | --- |
| movie details | `overview`, `tagline` | one `language=en-US` details call, only when `overview` is blank |
| series details | `overview`, `tagline` | same |
| season details | season `overview`, each episode's `overview` and `name` when blank | one English season call fills every blank field in it |
| episode page | reads the season, so it inherits | none |
| person | `biography` | one English person call |

Cards, grids, search hits, the home slider and `/pick` do **not** fall back: a blank overview there renders as no overview (those components already handle an empty string). So a grid of 20 cards never makes 40 requests.

Implementation: `tmdbFetchFilled(path, fields)` next to `tmdbFetch` (`src/lib/tmdb/client.ts`). When the first listed field is blank and the page is not English, it makes one English request and fills every blank listed field; a failed fallback keeps the blank. English text shown on an Arabic page is wrapped in `dir="auto"` (see 7.4).

**Built** for movie details, series details and person. **Not built** for seasons and episodes (the series package: the fill there is per episode inside the season response, so it needs its own few lines in `seasons.ts`).

### 5.2 Stored title snapshots

`Rating`, `WatchStatus`, `Favorite`, `CustomListItem`, `TitleNote`, `RecentView`, `PersonFollow` store the title (and poster) the page showed when the user saved. On an Arabic page that is the Arabic title. Most library pages do not show the snapshot: `/watchlist`, `/favorites`, `/lists/[id]`, `/l/[token]` and `/upcoming` re-fetch details from TMDB in the page's language. The snapshot is shown as-is by: the stats "top rated" row, `/notes`, the recently-viewed row, `/following`'s people list, and the export file.

Accepted limit: those five places show the title in the language it was saved in, which can differ from the page's language. It is wrapped in `dir="auto"` so it reads correctly either way. A fix (re-fetching by id) would add TMDB calls to pages that are database-only by design.

`importRows` runs in a server action, so imported rows always get English titles.

**"Find in your library" in either language (built 2026-12-27; it was an accepted limit before).** `?q=` and `sort=title` on `/watchlist`, `/favorites` and `/lists/[id]`, and the title half of `/notes?q=`, used to match and order the stored snapshot only, so an Arabic search did not find a title stored in English (every imported row is) and the reverse, while the card showed TMDB's title in the page's language.

Chosen: one global table `TitleName` (`mediaType`, `tmdbId`, `locale`, `title`; no user data) holding TMDB's title per language, rather than a `titleAr` column on each of the five snapshot tables (five migrations and five backfills for the same public fact, stored once per user) or a TMDB search per row (a request per row on pages whose search is one database query).

- Filled, always in `after()` so no write or page waits on it: by every library write that stores a snapshot (both languages), by an import batch (English reused from the batch's own lookups), by the library grids (the titles they just fetched, in the page's language; not by a paginated page in title order, see below), and by `scripts/backfill-title-names.mjs`, a step of the release: after `prisma migrate deploy`, before the deploy, and once more after it.
- Searched in raw SQL only: a row matches when its stored title or any `TitleName` title for the same `(mediaType, tmdbId)` contains `q`. Prisma cannot join a table it has no relation to, so with `q` the rows and the count are both raw and share one condition (`titleMatches` in `src/lib/queries/libraryRows.ts`); there is no Prisma copy of the search to drift from it. Without `q` and without `sort=title` the queries are the Prisma ones from before.
- `sort=title` orders by the name in the page's language when `TitleName` has one, else by the snapshot (`en-x-icu`, `id` tie-break). The locale is an explicit argument from the page, validated with `toLocale`.
- Title order and filling the table (review, 2026-12-29). The names are the keys `sort=title` sorts by, so a fill moves the rows it names: on `/ar` a row that gets its Arabic name drops behind every row still ordered by an English snapshot. A grid that stored the names of the page it had just shown therefore made page 2, read at the same offset, start 20 rows late (rows 21-40 never shown). Two rules follow. A paginated page in title order stores no names (`rememberShownTitles`' `titleOrder`; every other order, and the unpaginated `/favorites`, still do). And the backfill is not optional housekeeping: it runs before the new code serves traffic, so that existing rows already have their names; what is left afterwards is the ordinary case of a write between two page loads.
- An import's lookups and the names fetched after each batch share one budget of `IMPORT_CONCURRENCY` TMDB requests per server instance (`withLookupSlot`): the page sends batch N+1 while batch N's names are still being fetched, and two pools would be twice the budget.

Still accepted: a title with no `TitleName` row for a language is matched and ordered by its snapshot alone until one of the writers above reaches it (so title order can change between two visits while names arrive), and where TMDB has no Arabic title the `ar` name is the English or original one (what the Arabic card shows).

### 5.3 Matching by genre name

TMDB translates genre names. Every place that compares or keys by name:

| Place | What it does | Safe? |
| --- | --- | --- |
| `GenreChips` (`resolveGenreChips`) | maps a detail page's genre names back to ids through the genre catalogue | Yes: both fetches happen in the same request, so the same language |
| `/pick?genre=<name>` (`parsePickQuery`, `pickGenres`, `PickFilters`) | the URL carries a genre name | Within one language, yes. Switching language with a genre selected drops the filter (the name is unknown in the other language; `parsePickQuery` drops unknown values). Accepted |
| Stats `genreTitles` / `rankGenres` / `GenreBars` | counts titles per genre name | Yes: one language per request. "Other" is our own string and needs translating |
| `MediaCard`, `Billboard`, `PickCard`, `recent.ts` | display only | Yes. `recent.ts` stores up to 3 genre names in the snapshot (see 5.2) |
| `src/lib/follows.ts` | excludes talk/news/reality and documentaries | Yes: by genre **id** |
| genre page metadata | `` `${genre.name} Movies` `` and `genre.name.toLowerCase()` | Needs an ICU message; `toLowerCase()` is meaningless in Arabic (media package) |

Not genre, but the same class of risk, **to verify by the people package**: `src/lib/follows.ts` detects self-appearances by character name ("Self", "Himself", "archive footage") and crew roles by `job` / `known_for_department`. TMDB is believed to leave `job`, `department`, `known_for_department` and series `status` in English for every language, and to translate character names only rarely. Check `/ar/people/287` and `/ar/following` against the Brad Pitt fixture rules; if TMDB does translate them, fetch credits with `language: "en-US"` for the rules and use the localized names only for display.

## 6. Dates and numbers

- `intlLocale(locale)` (`src/i18n/format.ts`) is the only locale handed to `Intl.*`: `en-US` or `ar-u-nu-latn`. Latin digits in Arabic: ratings, years, runtimes and counts read the same in both languages, and the server and an older browser cannot disagree about the numbering system (which would be a hydration mismatch).
- The calendar stays Gregorian (plain `ar` is; never use `ar-SA`, which is Hijri).
- Every existing UTC rule stays. The shared helpers are converted and frozen (package 0); each takes the app's `Locale` (`useLocale()` in a component, `await getLocale()` in an async one) and applies `intlLocale` itself: `formatDate(iso, locale)` and `formatRuntime(minutes, locale)` (`src/lib/utils.ts`; "2h 19m" / "2 س 19 د", written out rather than `Intl` units because a Client Component calls it and ICU versions abbreviate differently), `airDateLabel(date, locale)` (`src/lib/upcoming.ts`), `historyDayLabel(day, locale)` (`src/lib/history.ts`), `regionName(code, locale)` (`src/lib/whereToWatch.ts`, server only). Still to convert, each inside one package: the month label in `src/lib/follows.ts` (5), `formatCount` and month names in `src/lib/stats.ts` (10), the `toLocaleString("en-US")` calls in the import feature (12).
- Pass explicit fields to `Intl.DateTimeFormat` (`day`, `month: "long"`, `year`), never `dateStyle`: `dateStyle: "medium"` in Arabic prints "01/01/1970", not a month name.
- next-intl's request config pins `timeZone: "UTC"`.
- ICU plurals in messages (`{count, plural, ...}`) are formatted by next-intl with locale `ar`. Current ICU (Node 22+, browsers since 2023) uses Latin digits for `ar`. To be safe on older browsers, do not put a bare `#` in an Arabic plural message that renders in a Client Component; pass the formatted number as a second argument instead (see 7.2).

## 7. Conventions for every translation builder

### 7.1 Files and keys

- Your package owns one or more namespaces: `messages/en/<ns>.json` and `messages/ar/<ns>.json`. Edit only those two files per namespace, plus your source files. The files exist already (empty); `src/i18n/messages.ts` already imports them. Do not add a namespace without telling the coordinator.
- English values must be **byte-identical** to the text in the UI today, including odd capitalisation ("Tv Shows", "Log Out").
- Keys: `namespace.section.key`, camelCase, named for meaning, not for the English words (`empty.noMatches`, not `noTitlesMatch`). One level of nesting per component or page section. Keys that mirror a code value use that value (`lists.now_playing`).
- Shared words already exist in `common` (`actions.tryAgain`, `actions.seeAll`, nav and menu labels, `toast.*`, `pagination.*`, `card.*`, `biography.*`, `share.label`). Use them; if you need a new shared word, put it in your own namespace and list it in your report. Do not edit `common.json` or `shared.json` (the foundation's server-only namespace).
- Inside your namespace, the top-level key `client` holds every string a Client Component reads; everything else is server-only (section 3.1). `useTranslations("library.client.status")`, `getTranslations("library.page")`.
- Never build a sentence from fragments. One message per sentence, with arguments.

### 7.2 ICU

- Interpolation: `"signedInAsEmail": "Signed in as {email}"`.
- Plurals: Arabic needs all six forms. Always write `zero`, `one`, `two`, `few`, `many`, `other`:

  ```json
  "titles": "{count, plural, zero {لا أعمال} one {عمل واحد} two {عملان} few {{formatted} أعمال} many {{formatted} عملًا} other {{formatted} عمل}}"
  ```

  English: `"{count, plural, one {# title} other {# titles}}"`, or with `{formatted}` when the number needs grouping. Pass `{ count, formatted: format(count) }`.
- Rich text (a link or `<strong>` inside a sentence): `t.rich("key", { link: (chunks) => <Link href={...}>{chunks}</Link> })` with `"key": "Read the <link>guide</link>."`. Never split the sentence around the element.
- Never a bare `#` in an Arabic plural: it prints with the locale's default digits, which older ICU makes Arabic-Indic, and the server and browser then disagree (React #418). Pass the number as an argument (`{formatted}` or `{count}` inside the branch). English may use `#`.
- The test `src/i18n/messages.test.ts` fails if the two locales' keys differ, if a message is not valid ICU, if the arguments of a message differ between locales, if an Arabic plural lacks one of the six forms, or if an Arabic message contains `#`.

### 7.3 Server and Client Components

- **Default: translate in a Server Component.** `const t = await getTranslations("media.grid")` from `next-intl/server`. Server-only strings cost the browser nothing. A synchronous Server Component that no client file imports may use `useTranslations` with any namespace.
- Client Component: `const t = useTranslations("media.client.filters")` from `next-intl`; only `common` and `<namespace>.client` exist in the browser (section 3.1; a test enforces it). When a Client Component only displays a sentence, prefer passing the translated string down as a prop from its server parent.
- Toasts and other text fired from an event handler: take `t` (or a hook that wraps it) at the top of the component. The shared ones are hooks: `const saveFailedToast = useSaveFailedToast()` (`features/common/saveFailedToast.ts`), `const shareLink = useShareLink()` (`features/common/ShareButton.tsx`).
- Pure functions in `src/lib` that return English sentences today (section 8) return a code or a structured value instead; the component turns it into a message. `src/lib` must not import next-intl (it is also used by tests and actions). Exception: `src/lib/tmdb/client.ts` reads the locale.
- Module-level constants holding labels (`SORT_LABELS`, `WATCHLIST_TABS`, crew group labels) become maps of **keys**; the component calls `t(key)`.
- `aria-label`, `alt`, `title`, `placeholder`, `textValue`, toast text, `<caption>`, visually hidden tables and SVG `aria-label`s are user-visible strings: translate them all.
- Metadata, the one pattern: a static `export const metadata` becomes `generateMetadata`, which reads `const [t, locale] = await Promise.all([getTranslations("<ns>.meta"), getLocale()])` and returns `buildMetadata({ title: t("title"), locale })`; an indexable page also passes `path: paths.x()` (section 10). Every page passes `locale` (without it an Arabic page would get the English site description as its fallback); only indexable pages pass `path`. It still must not throw: keep the try/catch around TMDB and return `buildMetadata({ title: t("fallback"), locale })`. `src/app/[locale]/movies/page.tsx` is the example.
- `error.tsx` files are Client Components: `useTranslations`. Follow `src/app/[locale]/people/error.tsx`.

### 7.4 RTL

Convert physical classes to logical ones in every file you touch. In LTR they produce the same pixels.

| Physical | Logical |
| --- | --- |
| `ml-*` / `mr-*` | `ms-*` / `me-*` |
| `pl-*` / `pr-*` | `ps-*` / `pe-*` |
| `left-*` / `right-*` | `start-*` / `end-*` |
| `text-left` / `text-right` | `text-start` / `text-end` |
| `rounded-l-*` / `rounded-r-*` | `rounded-s-*` / `rounded-e-*` |
| `border-l` / `border-r` | `border-s` / `border-e` |
| `space-x-*` | `gap-*` on a flex parent (or add `rtl:space-x-reverse`) |
| `translate-x-*` used to position | add the mirrored `rtl:` variant (`rtl:-translate-x-1/2`) |
| gradients `bg-gradient-to-r` that follow reading direction | add `rtl:bg-gradient-to-l` |

Arbitrary responsive variants convert the same way (`md:right-[8.5rem]` becomes `md:end-[8.5rem]`). `inset-x-*`, `mx-*`, `px-*`, `justify-between`, flex and grid order need nothing: they follow `dir`.

**Must flip:** chevrons and arrows that mean "next/previous" or "go to" (pagination arrows, "See all" arrows, breadcrumb separators, back links): add `rtl:rotate-180` (or `rtl:-scale-x-100`). The pagination order itself follows `dir`.

**Must not flip:** posters, backdrops, profile photos, logos (TMDB, JustWatch, provider logos), the play icon, video players and trailers, the star icon, check marks, the search magnifier, the brand name "Watch Wave" (stays Latin), charts' time axis (the month chart reads January to December left to right in both languages: wrap it in `dir="ltr"`), the rating histogram's 1 to 10 axis (`dir="ltr"`), the 10-star rating row (`dir="ltr"`: star 1 stays on the left so the fill direction matches the icon), number ranges, runtimes, years, IMDb ids, emails, URLs and tokens (`dir="ltr"` on read-only fields that show them).

**Mixed-direction text:** anything that can be English on an Arabic page (TMDB overview, biography, review text, user names, list names, notes, stored titles) gets `dir="auto"` on its block element. It changes nothing on English pages. Inline English inside an Arabic sentence (a title in "Because you liked {title}") is wrapped by the argument: `t.rich("because", { title: (c) => <bdi>{c}</bdi> })`.

Swiper needs nothing: it reads the inherited CSS `direction` (**verified** in its source). HeroUI 3.2 uses logical properties and follows `dir`; popover `placement="bottom end"` already means the reading end.

### 7.5 Tests

- Unit tests need no provider. `vitest.setup.ts` mocks `next-intl`, `next-intl/server` and `@/i18n/navigation` so components render the **real English messages**; an existing assertion on English text keeps passing only if your English JSON is byte-identical. That is the check that you did not change English.
- Tests that mock `next/navigation` keep working: the mocked `@/i18n/navigation` delegates to it.
- Add one Arabic assertion per package where logic is involved (a plural, a date): render with `createTranslator({ locale: "ar", messages: messages.ar })` from `use-intl/core`.
- Run `npm test -- --run` (`NODE_OPTIONS=--no-experimental-webstorage` on Node 26), `npm run lint`, `npx tsc --noEmit`, `npm run build`. `tsc` checks every `t("key")` against the English JSON.
- By hand: open your pages under `/ar` at 390, 768 and 1440 wide and compare with the English page mirrored.
- **The Playwright harness is English only.** `scripts/visual/behavior.mjs` and every `scripts/visual/signed-in/*.mjs` select on English text and accessible names ("Add to watchlist", "Save country and services", "Mark as watched") and run against English pages. They are the regression gate for "English did not change": **an English string must stay byte-identical**, including odd capitalisation and punctuation, or a check fails. Do not edit the harness to make a check pass; do not add Arabic checks to it (report what you would add). Section 9 names the files each package must keep green.
- The signed-in harness seeds one user in one dev database and signs in three times per run from one IP (limit 30 per 15 minutes), and several modules edit that user's rows. Two runs at the same time break each other, and more than ten runs in 15 minutes lock the sign-in. Runs must be serialized: the coordinator says who runs it when.

### 7.6 Arabic style

Modern Standard Arabic as Arabic streaming services write it: short, direct, no word-for-word calques.

- Buttons and actions use the verbal noun or the imperative consistently: actions that change state use the noun form ("إضافة إلى قائمة المشاهدة", "إزالة من المفضّلة", "حفظ", "إلغاء"); prompts that address the user use the masculine imperative as the generic form ("أعد المحاولة", "اختر لي").
- Address the user in the second person singular masculine as the neutral default ("قائمتك", "تصفّحتَه").
- Use tanween and shadda only where they prevent a misreading ("قريبًا", "المفضّلة"); do not fully vowel text.
- Arabic punctuation: "،" and "؟". Ellipsis is "...". No space before punctuation.
- Brand, titles, people's names and service names are never translated or transliterated by us (TMDB supplies Arabic titles where they exist).
- Numbers are Latin digits. Ratings stay "8.5/10" style, wrapped in `dir="ltr"` when they contain a slash or a range.

### 7.7 Glossary

| English | Arabic | Note |
| --- | --- | --- |
| Watch Wave | Watch Wave | brand, stays Latin |
| Movie / Movies | فيلم / أفلام | |
| Series, TV show(s) | مسلسل / مسلسلات | one word for both "series" and "Tv Shows" |
| Season | موسم (المواسم) | "الموسم 2" |
| Episode | حلقة (الحلقات) | "الحلقة 5" |
| Trending | الرائج | "الرائج هذا الأسبوع"; today "الرائج اليوم" |
| Popular | الأكثر شعبية | |
| Top rated | الأعلى تقييمًا | |
| Now playing | يُعرض الآن | |
| Upcoming (movies) | يُعرض قريبًا | |
| Upcoming (episodes) | الحلقات القادمة | |
| On the air / Airing today | يُعرض حاليًا / يُعرض اليوم | |
| People | المشاهير | one person: "شخص"; in credits use the role |
| Cast / Crew | طاقم التمثيل / فريق العمل | |
| Director / Writer / Creator | المخرج / الكاتب / مبتكر العمل | "Directed by": "إخراج"; "Written by": "تأليف"; "Created by": "ابتكار" |
| Genre(s) | النوع / الأنواع | |
| Overview | نبذة | |
| Trailer / Videos | الإعلان التشويقي / مقاطع الفيديو | "الإعلان" alone reads as an advertisement |
| Reviews | المراجعات | |
| Rating (the user's) | تقييمك | verb "قيّم"; "Rate": "تقييم" |
| Rating (TMDB score) | التقييم | |
| Watchlist | قائمة المشاهدة | "Add to watchlist": "إضافة إلى قائمة المشاهدة" |
| Watched | تمّت المشاهدة | "Mark as watched": "وضع علامة «تمّت المشاهدة»"; "Mark as unwatched": "إزالة علامة «تمّت المشاهدة»"; a seen mark on a card: "تمّت المشاهدة" |
| Favorites | المفضّلة | "Add to favorites": "إضافة إلى المفضّلة" |
| List(s) | قائمة / القوائم | custom lists: "قوائمي" where "Your lists" |
| Notes / Your note | الملاحظات / ملاحظتك | |
| Stats | الإحصائيات | |
| Following / Follow / Unfollow | من أتابعهم / متابعة / إلغاء المتابعة | never "المتابَعون" (one vowel mark from "followers") |
| Pick for me | اختر لي | "Pick another": "اختر غيره" |
| Continue watching | متابعة المشاهدة | |
| Recently viewed | ما تصفّحتَه مؤخرًا | pages opened, not titles watched |
| Because you liked {title} | لأنك أحببت {title} | |
| Where to watch | أين تشاهد | "On my services": "على خدماتي"; "Stream / Rent / Buy": "بثّ / استئجار / شراء" |
| Search | بحث | placeholder "بحث..." |
| Filter / Sort | تصفية / ترتيب | "Reset filters": "مسح عوامل التصفية" |
| See all | عرض الكل | |
| Read more / Show less | قراءة المزيد / عرض أقل | |
| Share / Copy link | مشاركة / نسخ الرابط | "Link copied": "تم نسخ الرابط" |
| Sign in / Log in | تسجيل الدخول | |
| Sign out / Log out | تسجيل الخروج | |
| Create account / Sign up | إنشاء حساب | |
| Email / Password / Name | البريد الإلكتروني / كلمة المرور / الاسم | |
| Forgot password? | نسيت كلمة المرور؟ | |
| Account | الحساب | "Delete account": "حذف الحساب" |
| Save / Cancel / Delete / Remove / Edit | حفظ / إلغاء / حذف / إزالة / تعديل | |
| Import / Export | استيراد / تصدير | |
| Try again | أعد المحاولة | |
| Could not load … right now. | تعذّر تحميل … حاليًا. | the standard error sentence |
| Could not save. Try again. | تعذّر الحفظ. أعد المحاولة. | `common.toast.saveFailed`, through `useSaveFailedToast()` |
| No results | لا توجد نتائج | |
| Loading | جارٍ التحميل | |
| soon | قريبًا | |
| minutes / hours | دقيقة / ساعة | runtime "2 س 15 د" |
| Language | اللغة | switcher options: "English", "العربية" |
| Title(s) (a movie or a series) | عمل / أعمال | the one word everywhere: "12 عملًا", "لا توجد أعمال مطابقة"; never "عنوان/عناوين" |
| Navigation nouns | الأفلام / المسلسلات / المشاهير | definite in menus and headings |
| Signed in as | مسجّل الدخول بحساب | |
| History | سجل المشاهدة | |
| Series status | مستمر / انتهى / أُلغي / قيد الإنتاج | Returning Series / Ended / Canceled / In Production; TMDB sends these in English on Arabic pages, map them |
| Runtime / Release date | المدة / تاريخ الإصدار | |
| Biography / Known for | السيرة الذاتية / اشتهر بـ | |
| Departments | التمثيل / الإخراج / الكتابة / الإنتاج | Acting / Directing / Writing / Production; TMDB sends these in English, map them |
| Keywords | الكلمات المفتاحية | |
| Collection | السلسلة | |
| Network | الشبكة | |
| Similar / Recommendations | أعمال مشابهة / توصيات | |
| Country | البلد | |
| Streaming services | خدمات البث | |
| Shared (a list) | مشتركة | |
| New episode | حلقة جديدة | |
| Recently aired / This week / Later | عُرضت مؤخرًا / هذا الأسبوع / لاحقًا | |
| Verify email | تأكيد البريد الإلكتروني | |
| Reset password | إعادة تعيين كلمة المرور | |
| Unsaved changes | تغييرات غير محفوظة | |
| Previous / Next (page) | السابق / التالي | "Page 3": "الصفحة 3" |
| Your rating | تقييمك | card badge: "تقييمك: 9 من 10" |
| On your services | على خدماتك | |

## 8. Server actions and validation return codes

Most actions already answer with codes (`{ error: "unauthenticated" | "notFound" | "duplicate" | "limit" | "tooLong" | "invalid" | "rateLimited" }`). These return English sentences today and change to codes, with the form mapping a code to a message:

| File | Today | Becomes |
| --- | --- | --- |
| `src/lib/actions/createAccount.ts` | zod messages for name, email; `_form`: "Could not create account. Please try again.", "Email already exists", `TOO_MANY_ATTEMPTS` | field codes `nameTooShort`, `emailInvalid`, `passwordTooShort`; `_form` codes `failed`, `emailExists`, `tooManyAttempts` |
| `src/lib/authSchemas.ts` | `passwordSchema` message; `TOO_MANY_ATTEMPTS` sentence | code `passwordTooShort`; `TOO_MANY_ATTEMPTS` keeps its **value** (NextAuth carries it as the error string and `LoginForm` compares it) but is never shown: the form shows `t("errors.tooManyAttempts")` |
| `src/lib/auth/authOptions.ts` | `INVALID_CREDENTIALS` sentence | same treatment: an identifier, displayed through a message |
| `src/lib/actions/passwordReset.ts` | email zod message; `INVALID_LINK`; "Could not reset your password. Please try again." | `emailInvalid`, `invalidLink`, `failed` |
| `src/features/auth/CreateAccountForm.tsx` | "Account created. Please sign in." | message key |
| `src/lib/libraryImport.ts` | file refusals and warnings as sentences (`UNKNOWN`, "This file has no titles.", "over 10 MB", row-limit sentence, encoding warning, per-kind refusals) | `{ code, values? }`; `ImportView` renders them |
| `src/lib/csv.ts` | damaged-file reasons | `{ code, row }` |
| `src/lib/stats.ts` | `capNote`, estimate texts | structured values; the stats components build the message |
| `src/lib/follows.ts` | reason labels ("Directed by", "as {character}", "+N more"), month labels | reason kinds; `FollowFeed` renders |
| `src/lib/upcoming.ts`, `src/lib/utils.ts`, `src/lib/history.ts` (`historyDayLabel`) | date labels in `en-US` | **done**: take a locale (section 6) |
| `src/lib/types/{discover,trending,crew}.ts`, `features/library/watchlistTabs.ts` | label maps | key maps |
| `src/lib/whereToWatch.ts` | `servicesPage` summary sentences, `regionName` in English | **done**: structured `ServicesSummary`; `regionName(code, locale)` |
| `src/lib/history.ts` | `episodesLabel`, `moreLabel` sentences | structured values (package 10) |

Zod schemas keep validating exactly as they do; only the `message` strings become codes. The existing tests that assert the English sentence move to the component test (which renders English through the mocked translator).

## 9. Translation fan-out

Twelve packages run in parallel on one branch. Their file sets are disjoint, and that is checked, not promised: `docs/superpowers/specs/2026-12-11-i18n-packages.json` is the manifest and `src/i18n/packages.test.ts` fails unless every file under `src/` and every namespace has exactly one owner (a file belongs to the owner whose listed path is its longest prefix; whatever no package lists is the foundation's).

### 9.1 Rules for every package

1. **Edit only your own paths and your own namespace files** (`messages/en/<ns>.json`, `messages/ar/<ns>.json`). A test file belongs to the directory it sits in.
2. **Never change an exported signature or a component's props, in any file, yours included**, except by adding an optional trailing parameter or an optional prop to a file you own. Other packages import your components and call your functions while you work; a changed signature breaks their type check or, worse, merges cleanly and breaks at run time.
3. **If you need a change outside your list, or a signature change, do not make it. Report it** (file, what, why) and work around it for now (a message in your own namespace, a wrapper in your own directory).
4. The foundation's files are frozen: everything in `src/` that no package lists (`src/components/*`, `src/i18n/*`, `src/providers/*`, `src/hooks/*`, `src/lib/**` unless listed, `src/app/[locale]/{layout,page,not-found}.tsx`, `src/app/[locale]/{movies,series}/page.tsx`, `src/app/paths.ts`, `sitemap.ts`, `robots.ts`, `/api/export`, `/cal`), `messages/*/common.json`, `messages/*/shared.json`, and outside `src/`: `vitest.setup.ts`, `eslint.config.mjs`, `next.config.js`, `package.json`, `scripts/visual/**`, `CLAUDE.md`, `README.md`, this document and the manifest. Notes for `CLAUDE.md` go in your report; the coordinator writes them in.
5. Inside package directories these files are also the foundation's, translated and frozen: `features/media/MediaCard.tsx`, `features/media/MediaCard.test.tsx`, `features/library/HeroLibraryControls.tsx`, `features/library/HeroLibraryControls.test.tsx`, `features/library/SeenMark.tsx`, `features/library/useSeenKeys.ts`, `features/library/seenMarks.test.tsx`, `features/ratings/RatingBadge.tsx`, `features/ratings/RatingBadge.test.tsx`, `features/common/RatingBadge.tsx`, `features/common/RatingBadge.test.tsx`, `features/common/ShareButton.tsx`, `features/common/ShareButton.test.tsx`, `features/common/saveFailedToast.ts`, `features/common/saveFailedToast.test.tsx`, `features/common/downloadBlob.ts`, `features/people/Biography.tsx`, `features/people/Biography.test.tsx`, `features/notes/noteDrafts.ts`, `features/notes/noteDrafts.test.ts`.
6. English strings stay byte-identical (7.1, 7.5). The harness files in your row must pass against the English site.
7. No new dependency, no new namespace, no `loading.tsx`.

### 9.2 What is already converted (package 0)

Use these as they are; their signatures are frozen.

| Thing | Signature | Messages |
| --- | --- | --- |
| Save-failed toast | `const saveFailedToast = useSaveFailedToast()` then `saveFailedToast()` (`features/common/saveFailedToast.ts`); applied at all 14 call sites. In a test: `vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => mockToast }))` | `common.toast.saveFailed` |
| Share / copy link | `const shareLink = useShareLink()` then `shareLink(title, url)`; `<ShareButton title>` | `common.toast.linkCopied`, `linkCopyFailed`, `common.share.label` |
| Dates and runtimes | `formatDate(iso, locale)`, `formatRuntime(minutes, locale)`, `airDateLabel(date, locale)`, `historyDayLabel(day, locale)`; `locale` is `useLocale()` / `await getLocale()` | none (`Intl`, and two unit abbreviations in `utils.ts`) |
| Country names | `regionName(code, locale)`, server only | none (`Intl.DisplayNames`) |
| Services summary | `servicesPage(...)` returns `summary: ServicesSummary`; render with `t(summary.kind, summary)` | `shared.services.*` |
| List pages | `/movies?list=`, `/series?list=`: titles and metadata; `listTitle` is removed | `shared.listPages.*`, `common.nav.lists.*` |
| `Biography` | `<Biography text limit?>`; its paragraph is `dir="auto"` | `common.biography.*` |
| `Pagination` | `<Pagination total>`; arrows flip in RTL | `common.pagination.*` |
| `MediaCard`, `ServicesBadge`, `SeenMark`, `RatingBadge` (both) | props unchanged; corners use `start`/`end` | `common.card.*` |
| `HeroLibraryControls`, `Billboard` | props unchanged; logical directions | none |
| Sign-out confirm | `confirmDropNoteDrafts(question)` | `common.userMenu.unsavedNote` |
| Verification email | `resendVerification(locale)` | (text: package 1) |
| Search palette language | `/api/search?locale=`, `searchMulti(query, page, locale?)` | none |
| Metadata | `buildMetadata({ title, description?, image?, path?, locale? })` (7.3) | yours |
| Release switch | `ARABIC_RELEASED` in `src/i18n/release.ts` (section 10) | none |

### 9.3 The packages

"Strings" is a rough count of user-visible strings (text, labels, `aria-*`, toasts, metadata). "Harness" lists the checks that must stay green; see 7.5 for how they are run. Paths are under `src/`.

| # | Package | Namespace | Paths | Harness | Strings | Special cases and frozen exports |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Auth and emails | `auth` | `features/auth/`, `app/[locale]/auth/`, `lib/auth/`, `lib/authEmails.ts`, `lib/authEmails.test.ts`, `lib/authSchemas.ts`, `lib/email.ts`, `lib/email.test.ts`, `lib/actions/createAccount.ts`, `lib/actions/createAccount.test.ts`, `lib/actions/passwordReset.ts`, `lib/actions/passwordReset.test.ts` | `behavior.mjs` (auth pages, the /auth redirects), `signed-in.mjs` (the sign-in itself) | ~70 | Codes instead of sentences (section 8); `createAccount` takes the locale as an argument like `resendVerification` already does, and `requestPasswordReset` reads it from a hidden `locale` form field (section 3), and the emails' subject and body come from `getTranslations({ locale, namespace: "auth.emails" })`; `setRequestLocale` on the two static pages; `dir="ltr"` on email and password inputs. **Frozen:** `resendVerification(locale)`, `AuthModal`'s props, `TOO_MANY_ATTEMPTS`'s value |
| 2 | Browse: grids, filters, trending | `media` | `features/media/`, `app/[locale]/movies/genre/`, `app/[locale]/series/genre/`, `app/[locale]/trending/`, `app/[locale]/keywords/`, `lib/types/discover.ts`, `lib/types/trending.ts` | `behavior.mjs`, `signed-in/home.mjs`, `signed-in/recent.mjs`, `signed-in/seen-marks.mjs` | ~80 | `MediaCard` is done and frozen (foundation). `aria-label`s and the favorite overlay; list-kind and genre metadata as messages without `toLowerCase()`; `BecauseYouLiked` with `<bdi>` title; `DiscoverFilters` label maps; "No titles match these filters.". **Frozen:** `DiscoverFilters`' `Filter`/`Option` and `nextDiscoverHref`, `ServicesToggle`, `MediaGrid`, `RelatedSection`, `RecordRecentlyViewed`, `RecentlyViewed`, `TrendingRow`, `BecauseYouLiked` props |
| 3 | Movie details, shared detail sections, favorites, ratings | `details` | `features/common/`, `features/movies/`, `features/favorites/`, `features/ratings/`, `app/[locale]/movies/[id]/`, `app/[locale]/favorites/`, `lib/types/crew.ts`, `lib/types/detail.ts`, `lib/types/enrichment.ts` | `behavior.mjs`, `signed-in/hero-layout.mjs`, `signed-in/ratings.mjs`, `signed-in/where-to-watch.mjs`, `signed-in/library-find.mjs` (the /favorites part) | ~110 | Share and favorite buttons in both heroes are positioned with `right-*`: convert to `end-*` (`HeroLibraryControls` is done) and run `hero-layout.mjs`; `RatingStars` stays `dir="ltr"`; `Lightbox` and gallery `aria-label`s; "Data by JustWatch"; reviews get `dir="auto"`; certification stays US; facts labels; TMDB `status` values arrive in English on Arabic pages: map them (glossary); crew labels: keep `CREW_GROUPS`' shape (`src/lib/follows.ts` reads its `jobs`), map `label` to a message in `KeyCrew`. **Frozen:** every `features/common` component's props, `FavoriteButton`, `DetailFavoriteButton`, `RatingControl`, `RatedGrid`, `MovieFacts`' slots |
| 4 | Series, seasons, episodes, networks | `series` | `features/series/`, `app/[locale]/series/[id]/`, `app/[locale]/networks/`, `lib/tmdb/seasons.ts`, `lib/tmdb/seasons.test.ts` | `behavior.mjs`, `signed-in/episodes.mjs`, `signed-in/home.mjs`, `signed-in/hero-layout.mjs` | ~85 | Plurals ("3 seasons", "12 episodes"); "S1 · E5" as one message; `EpisodeWatchToggle`'s "Mark episode {n} as watched"; `ContinueWatching` and the "New episode" pill (`left` becomes `start`); season picker; season and episode `overview`/`name` fallback (section 5.1) in `seasons.ts` (yours; stats and Continue Watching call it, so signatures stay); series `status` mapped (glossary). **Frozen:** `ContinueWatching`, `SeriesFacts`' slots, `useEpisodeWatches`' return shape |
| 5 | People and following | `people` | `features/people/`, `features/following/`, `app/[locale]/people/`, `app/[locale]/following/`, `lib/follows.ts`, `lib/follows.test.ts`, `lib/follows.tz.test.ts`, `lib/tmdb/people.ts`, `lib/tmdb/people.test.ts`, `lib/types/person.ts` | `behavior.mjs`, `signed-in/following.mjs`, `signed-in/hero-layout.mjs` (the person checks) | ~70 | Fetch credits with `language: "en-US"` for the rules in `follows.ts` (character names come back partly translated under `ar`), localized titles for display; `known_for_department` arrives in English: map it (glossary); `creditReason` returns kinds, `FollowFeed` renders one ICU message; UTC month labels with `intlLocale`; `FollowButton` labels with `{name}` in `<bdi>`. `Biography` is done and frozen. **Frozen:** `PersonCard`, `CastRow`, `CastRowSkeleton`, `FollowButton`, `PersonHero`'s slots, every exported signature of `people.ts` except optional trailing parameters |
| 6 | Search | `search` | `features/search/`, `app/[locale]/search/`, `app/api/search/` | `behavior.mjs` (search page, palette) | ~40 | `/api/search?locale=` is built (section 3). Palette rows, "Search all results", "Search is unavailable"; metadata "Search results for “{q}”" (Arabic quotes «»); `SearchTabs` per-kind counts; the `SearchBox`/`CommandPalette` trigger strings are done (`common.search`). **Frozen:** `SearchBox`'s `SEARCH_SHELL_CLASSES`, `CommandPalette`'s default export (the navbar renders both) |
| 7 | Library: watchlist, upcoming, calendar control | `library` | `features/library/`, `features/upcoming/`, `app/[locale]/watchlist/`, `app/[locale]/upcoming/` | `behavior.mjs`, `signed-in/watchlist.mjs`, `signed-in/library-find.mjs`, `signed-in/upcoming.mjs`, `signed-in/calendar.mjs`, `signed-in/where-to-watch.mjs` (the Watchlist tab part), `signed-in/hero-layout.mjs` | ~95 | `StatusControls` action labels; tab bar with counts; `LibraryToolbar` (`role="status"` match count is a plural); the services summary line is done (`shared.services`); section names on `/upcoming`; the calendar control's texts (the `.ics` file itself stays English: `/cal` has no page and no locale); `SeenMark`, `useSeenKeys` and `HeroLibraryControls` are done and frozen. **Frozen:** `StatusControls`, `LibraryToolbar`, `libraryHref`, `watchlistTabs` exports' shapes |
| 8 | Custom lists and shared lists | `lists` | `features/lists/`, `app/[locale]/lists/`, `app/[locale]/l/` | `behavior.mjs` (checks 41, 42), `signed-in/lists.mjs`, `signed-in/hero-layout.mjs` | ~80 | `AddToListControl` trigger "In {count} list(s). Change lists" is a plural; limit toasts with numbers; `AlertDialog` texts; shared page "N titles · A list on Watch Wave"; copy link localized (4.3) through `useShareLink()`, link field `dir="ltr"`; list names `dir="auto"`; shared-list metadata. **Frozen:** `AddToListControl`'s props |
| 9 | Notes and Pick | `notes`, `pick` | `features/notes/`, `features/pick/`, `app/[locale]/notes/`, `app/[locale]/pick/`, `lib/notes.ts` | `behavior.mjs` (checks 49, 50), `signed-in/notes.mjs`, `signed-in/pick.mjs` | ~90 | Notes: textarea `dir="auto"`, character counter, UTC edit dates (`formatDate(date, locale)` is done); `noteDrafts.ts` is frozen (the sign-out question is `common.userMenu.unsavedNote`). Pick: time options ("Up to {runtime}" with `formatRuntime(minutes, locale)`), genre names come from TMDB, overview `dir="auto"`, "Pick another". **Frozen:** `TitleNote`'s props |
| 10 | Stats and history | `stats` | `features/stats/`, `features/history/`, `app/[locale]/stats/`, `app/[locale]/history/`, `lib/stats.ts`, `lib/stats.test.ts`, `lib/history.ts`, `lib/history.test.ts` | `behavior.mjs` (checks 44, 51), `signed-in/stats.mjs`, `signed-in/history.mjs` | ~105 | Each chart's `aria-label` sentence and hidden `<table>`; charts stay `dir="ltr"` with translated labels; month names through `Intl` (UTC); hours estimate tooltip and the two "not counted" lines are plurals; "Other"; year select; history: `historyDayLabel(day, locale)` is done, `episodesLabel` and `moreLabel` return structured values, "See your history" on `/stats`. **Frozen:** `YearSelect`'s props, `yearOptions` |
| 11 | Account and where you watch | `account` | `features/profiles/`, `app/[locale]/profiles/` | `signed-in/account.mjs`, `signed-in/where-to-watch.mjs`, `signed-in/import-export.mjs` (the export button) | ~100 | Country names through `regionName(code, locale)` (done); the saved-button label must stay distinct from the name form's "Save" (`account.mjs`); delete-account dialog with the typed email (`dir="ltr"`); `VerifyEmailBanner` (already passes the locale); library counts are plurals; "Suggested from your location". **Frozen:** `ExportButton`'s props (the import page renders it) |
| 12 | Import | `import` | `features/import/`, `app/[locale]/import/`, `lib/libraryImport.ts`, `lib/libraryImport.test.ts`, `lib/csv.ts`, `lib/csv.test.ts` | `behavior.mjs` (check 47), `signed-in/import-export.mjs` | ~100 | Refusal and warning codes (section 8); progress and report counts are plurals with grouped numbers; the "not imported" table and **its CSV download stay English** (a data file; say so in the UI); status words per row; file names `dir="ltr"`; `import.client` is the largest client section (3.1) |

Each package passes `locale` to `buildMetadata` on every page and `path` on its indexable ones (7.3).

Where the three wave-5 features went: watch history is in package 10 with stats (they share `YearSelect` and `yearOptions`); the calendar feed control is in package 7 with `/upcoming` (the feed file at `/cal` stays English); seen marks are done in the foundation (`SeenMark`, `useSeenKeys`, `MediaCard`).

After the packages merge (the coordinator, or one builder): a full RTL pass at 390, 768 and 1440 on every page signed in and out (Swiper, the navbar's "soon" badge over the Torrent label, anything a package reported), the `CLAUDE.md` notes from the reports, the payload measurement (3.1), then the release switch (section 10).

Order: the packages are independent and can all start at once.

## 10. SEO

Built in the foundation: `buildMetadata`'s `path`/`locale`, `languageAlternates`, the sitemap, robots, and the alternates on the home page and the movie and series detail pages. Every other indexable page gets `path` and `locale` from the package that owns it.

- `buildMetadata({ title, description, image, path?, locale? })`: with `path` (the locale-free `paths.*` value) it adds `alternates.canonical` for the current locale and `alternates.languages` (`en`, `ar`, `x-default` = English), as absolute URLs from `siteUrl()`; with `locale` it sets `openGraph.locale` (`en_US` / `ar_AR`) and `alternateLocale`. Without them it returns exactly what it returns today, so untouched pages do not change.
- Sitemap: every entry gets `alternates.languages`, and each Arabic URL is listed as its own entry.
- Robots: the disallowed paths are repeated under `/ar` (`/ar/auth`, `/ar/profiles`, ...). `/l/` stays out of robots.txt in both languages.
- Personal pages keep their static, non-indexed metadata; only their titles are translated.

### 10.1 The release switch

`ARABIC_RELEASED` in `src/i18n/release.ts` is the one switch, **false on this branch until the packages have landed**. While it is false `/ar/*` is still served, so it can be built and tested, but nothing leads to it and nothing indexes it:

| | `false` | `true` |
| --- | --- | --- |
| Language link (`LanguageSwitcher`, and its `<li>` in the mobile menu) | renders nothing | shown |
| `languageAlternates(path)` | `undefined`: no `hreflang`, no canonical, no `og:locale` from `buildMetadata` or the home page | the three URLs |
| `sitemap.xml` | English URLs only, no alternates | every page once per language, with alternates |
| `/ar/*` pages | `<meta name="robots" content="noindex, nofollow">` from the root layout's metadata (`localeRobots`) | no robots tag (a page's own, like the shared list's, still applies either way) |
| `robots.txt` | unchanged in both states: it lists the private paths under `/ar` as well. `/ar` itself is not disallowed, because a crawler that cannot fetch a page never sees its `noindex` |

With the switch off, a signed-out English page is pixel-identical to the site before i18n. Both states are unit-tested (`metadata.test.ts`, `sitemap.test.ts`, `LanguageSwitcher.test.tsx`), and behavior check 59 reads the constant and runs the matching half: off, no language link, no hreflang, English-only sitemap and `noindex` on `/ar`; on, the language round trip. Releasing Arabic is flipping the constant in the final commit and re-baselining the 768 and 1440 screenshots for the language link.

## 11. What changes for English

- Response headers, status codes, URLs: nothing (verified).
- `<head>`: the home page and the movie and series detail pages gain `<link rel="canonical">`, `<link rel="alternate" hreflang>` and `og:locale`. `robots.txt` gains the `/ar` rules and `sitemap.xml` the Arabic URLs.
- HTML: the `<html>` and `<body>` tags are identical. The document also contains the next-intl message payload and, in CSS, the Arabic font's `@font-face` rules (no preload, so no extra request).
- Pixels: the language link in the navbar at 768 and 1440.
- Unmatched URLs: section 2.3.
- React Aria: English pages are wrapped in `<I18nProvider locale="en-US">` too. Without it React Aria follows the browser's language, so an Arabic browser on an English page got RTL overlays and Arabic built-in strings inside an LTR page. The server already rendered `en-US`: ten pages of the production build were compared before and after the change and the English HTML is identical (tags and text; only chunk file names differ between builds).
- Until `ARABIC_RELEASED` is true (10.1) the head and pixel changes above do not apply: no language link, no canonical, hreflang or `og:locale`, and the sitemap is English only.
- Class names: the shared widgets use logical utilities (`start-2`, `end-4`, `ps-4`, `border-e`), which compute to the same pixels in LTR.
