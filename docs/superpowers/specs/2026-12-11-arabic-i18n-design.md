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
| HeroUI / React Aria | `I18nProvider` only under `/ar`; `RouterProvider.useHref` localizes HeroUI hrefs |
| TMDB | `language=ar-SA` under `/ar`, decided inside `tmdbFetch`; one bounded English fallback for empty required text |
| Digits | Latin digits in Arabic (`ar-u-nu-latn` for every `Intl.*` call) |
| Messages | `messages/{en,ar}/<namespace>.json`, one namespace per work package |
| Server actions | Return codes, never sentences; the client translates |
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
- **Server actions and route handlers have no locale.** Next throws when root params are read there; `requestLocale()` catches that and answers `en`. This is deliberate: actions return codes (section 8), and TMDB calls made by actions (import, where-to-watch) stay English, which also keeps what they store consistent. The two places that need a locale take it as an argument, validated with `isLocale`: emails (section 4.4) and `/api/search` (section 5).
- **Client Components**: `useLocale()` and `useTranslations()` from `next-intl`. The root layout's `NextIntlClientProvider` passes the active locale's messages down.
- `setRequestLocale(locale)` is called in the root layout. Pages do not need it unless they are meant to be prerendered and use next-intl (only `/auth` and `/auth/forgot` are static today; the auth package must add it to those two pages).

Messages for all namespaces are sent to the client on every page. That is the simple choice; the ceiling is payload (an estimated 30 to 50 KB uncompressed once everything is translated). The upgrade path is a nested `NextIntlClientProvider` with `pick`ed namespaces per route.

## 4. Navigation

`src/app/paths.ts` is unchanged and stays the only href builder. It returns locale-free hrefs. The prefix is added in exactly these places:

| Where | How |
| --- | --- |
| `next/link`, `useRouter`, `usePathname` | Import `Link`, `useRouter`, `usePathname` from `@/i18n/navigation` (next-intl's `createNavigation`). Done for all 36 + 33 + 1 existing call sites. ESLint (`no-restricted-imports`) fails on a new `next/link` import or `useRouter`/`usePathname` from `next/navigation` |
| HeroUI `Link`, `Dropdown.Item href`, anything React Aria | `AriaRouterProvider`: `navigate` and `useHref` both go through `localizeHref` |
| Server `redirect()` | `redirect(await localized(paths.auth()))` (`localized` from `@/i18n/server`). Keeps Next's own `redirect`, so `never` narrowing still works. Done for all 17 call sites; ESLint (`no-restricted-syntax`) fails on a `redirect(` whose argument is not awaited |
| `window.location.assign`, `signOut({ callbackUrl })`, `signIn(provider, { callbackUrl })` | `localizeHref(paths.home(), locale)` with `useLocale()` (or `document.documentElement.lang` outside a component) |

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

### 4.4 Emails (not built; auth package)

`src/lib/authEmails.ts` builds links with `siteUrl()` + `paths.*`. To land in the right language, `requestPasswordReset`, `createAccount` and `resendVerification` take a `locale` argument from the form (`useLocale()`), validate it with `isLocale`, read it before `after()`, and pass it to the senders, which use `localizeHref(path, locale)` and `getTranslations({ locale, namespace: "auth.emails" })` for subject and body. Until then every email is English with English links.

## 5. TMDB

- `tmdbFetch` sends `language=ar-SA` when the page being rendered is Arabic (`tmdbLanguage(await requestLocale())`), `en-US` otherwise. No call site changes. The language is in the URL, so the 24h data cache keeps one entry per locale.
- A caller can override with `params.language` (it is spread after the default). `/api/search` does this: the command palette sends `&locale=ar`, the handler validates it and passes it to `searchMulti`. (Search package; until then the palette's results are English titles on Arabic pages.)
- `/images` calls keep `include_image_language: "en,null"`.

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
- Every existing UTC rule stays. The helpers that hard-code `"en-US"` take a locale: `formatDate` (`src/lib/utils.ts`), `airDateLabel` (`src/lib/upcoming.ts`), the month label in `src/lib/follows.ts`, `formatCount` (`src/lib/stats.ts`), `regionName` (`src/lib/whereToWatch.ts`, `Intl.DisplayNames`), and the `toLocaleString("en-US")` calls in the import feature. Each is converted by the package that owns it; the argument is `intlLocale(locale)`, and `timeZone: "UTC"` stays.
- next-intl's request config pins `timeZone: "UTC"`.
- ICU plurals in messages (`{count, plural, ...}`) are formatted by next-intl with locale `ar`. Current ICU (Node 22+, browsers since 2023) uses Latin digits for `ar`. To be safe on older browsers, do not put a bare `#` in an Arabic plural message that renders in a Client Component; pass the formatted number as a second argument instead (see 7.2).

## 7. Conventions for every translation builder

### 7.1 Files and keys

- Your package owns one or more namespaces: `messages/en/<ns>.json` and `messages/ar/<ns>.json`. Edit only those two files per namespace, plus your source files. The files exist already (empty); `src/i18n/messages.ts` already imports them. Do not add a namespace without telling the coordinator.
- English values must be **byte-identical** to the text in the UI today, including odd capitalisation ("Tv Shows", "Log Out").
- Keys: `namespace.section.key`, camelCase, named for meaning, not for the English words (`empty.noMatches`, not `noTitlesMatch`). One level of nesting per component or page section. Keys that mirror a code value use that value (`lists.now_playing`).
- Shared words already exist in `common` (`actions.tryAgain`, `actions.seeAll`, nav and menu labels). Use them; if you need a new shared word, put it in your own namespace and list it in your report. Do not edit `common.json`.
- Never build a sentence from fragments. One message per sentence, with arguments.

### 7.2 ICU

- Interpolation: `"signedInAsEmail": "Signed in as {email}"`.
- Plurals: Arabic needs all six forms. Always write `zero`, `one`, `two`, `few`, `many`, `other`:

  ```json
  "titles": "{count, plural, zero {لا أعمال} one {عمل واحد} two {عملان} few {{formatted} أعمال} many {{formatted} عملًا} other {{formatted} عمل}}"
  ```

  English: `"{count, plural, one {# title} other {# titles}}"`, or with `{formatted}` when the number needs grouping. Pass `{ count, formatted: format(count) }`.
- Rich text (a link or `<strong>` inside a sentence): `t.rich("key", { link: (chunks) => <Link href={...}>{chunks}</Link> })` with `"key": "Read the <link>guide</link>."`. Never split the sentence around the element.
- The test `src/i18n/messages.test.ts` fails if the two locales' keys differ, if a message is not valid ICU, if the arguments of a message differ between locales, or if an Arabic plural lacks a form.

### 7.3 Server and Client Components

- Server Component: `const t = await getTranslations("media.grid")` from `next-intl/server`.
- Client Component: `const t = useTranslations("media.grid")` from `next-intl`.
- Pure functions in `src/lib` that return English sentences today (section 8) return a code or a structured value instead; the component turns it into a message. `src/lib` must not import next-intl (it is also used by tests and actions). Exception: `src/lib/tmdb/client.ts` reads the locale.
- Module-level constants holding labels (`SORT_LABELS`, `WATCHLIST_TABS`, crew group labels) become maps of **keys**; the component calls `t(key)`.
- `aria-label`, `alt`, `title`, `placeholder`, `textValue`, toast text, `<caption>`, visually hidden tables and SVG `aria-label`s are user-visible strings: translate them all.
- Metadata: a static `export const metadata` becomes `generateMetadata` that reads the locale and calls `buildMetadata({ title: t("meta.title"), ..., path, locale })` (section 10). It still must not throw.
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
| Recently viewed | تصفّحتَه مؤخرًا | pages opened, not titles watched |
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
| `src/lib/upcoming.ts`, `src/lib/utils.ts` | date labels in `en-US` | take a locale |
| `src/lib/types/{discover,trending,crew}.ts`, `features/library/watchlistTabs.ts` | label maps | key maps |
| `src/lib/whereToWatch.ts` | `servicesPage` summary sentences, `regionName` in English | structured summary; `regionName(code, locale)` |

Zod schemas keep validating exactly as they do; only the `message` strings become codes. The existing tests that assert the English sentence move to the component test (which renders English through the mocked translator).

## 9. Translation fan-out

Twelve packages with disjoint files. "Strings" is a rough count of user-visible strings (text, labels, `aria-*`, toasts, metadata). Each package owns its namespace JSON files, its `src/features/*` directories, the listed `src/app/[locale]/*` pages (including their `error.tsx`, `loading.tsx`, metadata) and the listed `src/lib` files.

`src/components/Navbar*.tsx`, `LanguageSwitcher.tsx`, `src/app/[locale]/{layout,page,not-found}.tsx`, `src/i18n/*`, `src/providers/*`, `messages/*/common.json`, `vitest.setup.ts`, `next.config.js` and `eslint.config.mjs` belong to the foundation: packages do not edit them.

| # | Package | Namespace | Files | Strings | Special cases |
| --- | --- | --- | --- | --- | --- |
| 1 | Auth and emails | `auth` | `features/auth`; `app/[locale]/auth/**`; `lib/authEmails.ts`, `lib/email.ts`, `lib/authSchemas.ts`, `lib/actions/{createAccount,passwordReset}.ts`, `lib/auth/authOptions.ts` (the two constants only) | ~70 | Codes instead of sentences (section 8); email subject and body per locale with localized links (4.4); `setRequestLocale` on the two static pages; `dir="ltr"` on email and password inputs; metadata titles; `VerifyEmailBanner` is in package 12 |
| 2 | Browse: grids, cards, filters | `media` | `features/media`; `components/{Billboard,Pagination,Slider,Swiper,ListSkeleton,BillboardSkeleton,Heading,Link,Container,DropdownBackdrop}.tsx`; `app/[locale]/{movies/page,series/page,trending,movies/genre,series/genre,keywords,networks}/**`; `lib/types/{discover,trending}.ts`, `lib/discoverQuery.ts` | ~90 | `MediaCard` (another branch adds marks to it: merge first, then translate); `aria-label`s on cards and the favorite overlay position (`right-*`); pagination arrows flip and its `aria-label`s; list-kind titles ("Popular Movies") as messages, not `capitalize(kind) + " Movies"`; genre metadata without `toLowerCase()`; `BecauseYouLiked` with `<bdi>` title; `DiscoverFilters` label maps; "No titles match these filters." |
| 3 | Detail pages: shared sections | `details` | `features/common`, `features/movies`, `features/favorites`, `features/ratings`; `app/[locale]/movies/[id]/**`; `lib/types/{crew,enrichment,detail}.ts` | ~110 | Hero controls are absolutely positioned with `right-*` / `md:right-[8.5rem]`: convert to `end-*` and re-run `signed-in/hero-layout.mjs` in English; `RatingStars` stays `dir="ltr"`; toasts (`saveFailedToast`, share "Link copied"); `Lightbox` and gallery `aria-label`s; "Data by JustWatch"; reviews `dir="auto"`; certification stays US; facts labels (runtime, status, budget: `Intl` currency with `intlLocale`); TMDB status values map to messages |
| 4 | Series, seasons, episodes | `series` | `features/series`; `app/[locale]/series/[id]/**` | ~80 | Plurals ("3 seasons", "12 episodes"); "S1 · E5" style labels as one message; `EpisodeWatchToggle`'s "Mark episode {n} as watched"; `ContinueWatching` and the "New episode" pill (position `left` becomes `start`); season picker; air dates through `intlLocale`; season/episode metadata titles ("{show} — Season {n}") |
| 5 | People and following | `people` | `features/people`, `features/following`; `app/[locale]/{people,following}/**`; `lib/follows.ts` (labels only), `lib/types/person.ts` | ~70 | Verify TMDB credit fields under `language=ar` (section 5.3); `creditReason` returns kinds, `FollowFeed` renders "Directed by A · B as C +2 more" as one ICU message; UTC month labels with `intlLocale`; `Biography` "Read more"; `FollowButton` labels with `{name}` in `<bdi>` |
| 6 | Search | `search` | `features/search`; `app/[locale]/search/**`; `app/api/search/route.ts`, `lib/tmdb/search.ts` (locale argument only) | ~40 | `/api/search?locale=` validated with `isLocale` and passed as `params.language`; palette rows, "Search all results", "Search is unavailable"; metadata "Search results for “{q}”" (Arabic quotes «»); `SearchTabs` per-kind counts; `SearchBox`/`CommandPalette` trigger strings are already done (in `common.search`) |
| 7 | Library: watchlist, favorites page, upcoming | `library` | `features/library`, `features/upcoming`; `app/[locale]/{watchlist,favorites,upcoming}/**`; `lib/libraryFind.ts` (labels), `lib/upcoming.ts` (`airDateLabel` locale) | ~90 | `StatusControls` action labels; tab bar with counts; `LibraryToolbar` (`role="status"` match count is a plural; "N of your M matching titles"); `servicesPage` summaries; `airDateLabel` stays an absolute UTC date; section names; another branch adds a calendar control to `/upcoming`: merge first |
| 8 | Custom lists and shared lists | `lists` | `features/lists`; `app/[locale]/{lists,l}/**`; `lib/customLists.ts` (no strings expected) | ~80 | `AddToListControl` trigger "In {count} list(s). Change lists" is a plural; limit toasts with numbers; `AlertDialog` texts; shared page "N titles · A list on Watch Wave"; copy link localized (4.3), link field `dir="ltr"`; list names `dir="auto"`; shared-list metadata (list name is user text) |
| 9 | Notes and Pick | `notes`, `pick` | `features/notes`, `features/pick`; `app/[locale]/{notes,pick}/**`; `lib/notes.ts`, `lib/pick.ts` (labels only) | ~90 | Notes: textarea `dir="auto"`, character counter, `beforeunload` (browser text, nothing to do), `confirm()` text in `noteDrafts.ts`, UTC edit dates. Pick: time options ("Under 90 min"), genre option names come from TMDB, overview `dir="auto"`, "Pick another" |
| 10 | Stats | `stats` | `features/stats`; `app/[locale]/stats/**`; `lib/stats.ts` (labels, `formatCount`, `capNote`) | ~90 | Each chart's `aria-label` sentence and hidden `<table>` (caption, headers); charts stay `dir="ltr"` with translated labels; month names through `Intl` (UTC); hours estimate tooltip and the "had no runtime" / "could not be loaded" lines are plurals; "Other"; year select |
| 11 | Account and where to watch | `account` | `features/profiles`; `app/[locale]/profiles/**`; `lib/whereToWatch.ts`, `lib/actions/watchPrefs.ts` (no strings expected) | ~100 | Country names: `regionName(code, locale)` on the server only (ICU differs between Node and browsers); the saved-button label must stay distinct from the name form's "Save" (`signed-in/account.mjs`); delete-account dialog with the typed email (`dir="ltr"`); `VerifyEmailBanner`; library counts are plurals; "Suggested from your location" |
| 12 | Import and export | `import` | `features/import`; `app/[locale]/import/**`; `lib/libraryImport.ts`, `lib/csv.ts` | ~100 | Refusal and warning codes (section 8); progress and report counts are plurals with grouped numbers; the "not imported" table and **its CSV download stay English** (it is a data file; say so in the UI text); status words per row; file names `dir="ltr"`; `ExportButton` (in `features/profiles`, package 11) |

Each package passes `path` and `locale` to `buildMetadata` on its indexable pages (not on personal, noindex pages).

Cross-cutting, after the packages (one small follow-up package): sitemap and robots (section 10), the three wave-5 features (`/history`, the calendar control, seen marks) once merged, and a full RTL pass at three widths.

Order: packages are independent. 2 and 7 should start after the `MediaCard` and `/upcoming` branches have merged.

## 10. SEO

Built in the foundation: `buildMetadata`'s `path`/`locale`, `languageAlternates`, the sitemap, robots, and the alternates on the home page and the movie and series detail pages. Every other indexable page gets `path` and `locale` from the package that owns it.

- `buildMetadata({ title, description, image, path?, locale? })`: with `path` (the locale-free `paths.*` value) it adds `alternates.canonical` for the current locale and `alternates.languages` (`en`, `ar`, `x-default` = English), as absolute URLs from `siteUrl()`; with `locale` it sets `openGraph.locale` (`en_US` / `ar_AR`) and `alternateLocale`. Without them it returns exactly what it returns today, so untouched pages do not change.
- Sitemap: every entry gets `alternates.languages`, and each Arabic URL is listed as its own entry.
- Robots: the disallowed paths are repeated under `/ar` (`/ar/auth`, `/ar/profiles`, ...). `/l/` stays out of robots.txt in both languages.
- Personal pages keep their static, non-indexed metadata; only their titles are translated.

## 11. What changes for English

- Response headers, status codes, URLs: nothing (verified).
- `<head>`: the home page and the movie and series detail pages gain `<link rel="canonical">`, `<link rel="alternate" hreflang>` and `og:locale`. `robots.txt` gains the `/ar` rules and `sitemap.xml` the Arabic URLs.
- HTML: the `<html>` and `<body>` tags are identical. The document also contains the next-intl message payload and, in CSS, the Arabic font's `@font-face` rules (no preload, so no extra request).
- Pixels: the language link in the navbar at 768 and 1440.
- Unmatched URLs: section 2.3.
- React Aria on English pages is exactly as before (no `I18nProvider`).
