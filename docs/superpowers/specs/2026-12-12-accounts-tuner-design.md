# Accounts and Tuner: design (2026-12-12)

The owner asked for three things, in order, after the theme release, with no check-ins and the
recommended approach for each: (1) remove GitHub sign-in, (2) "a new auth system with more advanced
user preferences fields", (3) add the Tuner app (`uhf-reverse`, an IPTV player) "as a web app
integrated here to users". Every choice below is the builder's call, not the owner's.

Facts found first: production has 0 `User` rows and 0 `Account` rows (2026-12-12), so nothing is
migrated or stranded. Watch Wave's repository is public; Tuner's is private. Tuner is a Vite + React
SPA (hash router, state in `localStorage` and IndexedDB `tuner`) that reaches every playlist and
stream through a same-origin proxy (`/proxy`, plus FFmpeg `/probe`, `/transcode`, `/subs`).

## A. Remove GitHub sign-in

- Delete `GithubProvider`, the GitHub button in `LoginForm`, the `auth.client.login.github` message
  (en + ar), `GITHUB_ID`/`GITHUB_SECRET` from CI and CLAUDE.md. Google and credentials stay.
- The OAuth-only reset email says "GitHub or Google": reword to Google only (en + ar; the pinned
  English test changes with it).
- No data step: there are no GitHub accounts. `Account` table stays (Google uses it).
- Owner afterwards: delete `GITHUB_ID`/`GITHUB_SECRET` on Vercel and the GitHub OAuth app.

## B. Accounts: security controls and preferences

Ruling: keep the NextAuth v4 engine (JWT sessions, throttles, reset, verification, session
invalidation are hardened and covered by tests) and rebuild what the user sees and can control.
Cost if wrong: the owner wanted a library swap (e.g. Better Auth); that is a separate project and
nothing here blocks it.

### B1. Security section on /profiles (new server actions in `src/lib/actions/account.ts`)

- `changePassword({ current, next })`: credentials users only; throttled through `AUTH_LIMITS`
  (new `password-user:` key, 10 per hour); bcrypt-compares `current`; writes hash and
  `passwordChangedAt`, which already signs out every other session; the form then signs in again
  with the new password (same client flow as `resetPassword` + `LoginForm`). Codes:
  `wrongPassword`, `passwordTooShort`, `tooManyAttempts`, `unauthenticated`.
- `setPassword({ next })`: Google-only users (no `hashedPassword`) can add one, so they are not
  locked to Google. Same write.
- `signOutEverywhere()`: stamps `passwordChangedAt = now` (the existing "sessions before this are
  dead" mark; no new column), then the client signs out.
- The Google provider stays configured with no button (the owner had it commented out).
- Codes, never sentences; messages under `account.client.security.*`, en + ar.

### B2. Preferences (table `UserPreferences`, one row per user, cascades from `User`)

A table, not `User` columns, because `getCurrentUser()` selects the whole user row (the rule that
made `CalendarFeed` a table). Every field changes behaviour somewhere; nothing is stored for later.

| Field | Type | What it does |
|---|---|---|
| `language` | `en` \| `ar` \| null | Where sign-in lands (`/` or `/ar`) and the language of auth emails sent without a page (none today; used by sign-in landing only) |
| `startPage` | `home` \| `watchlist` \| `upcoming` | Page opened after sign-in |
| `movieGenreIds`, `tvGenreIds` | `Int[]`, max 10 each | Home row "From your favourite genres" (one discover call per type, optional section); default genre offered first on /pick |
| `hideSpoilers` | boolean | Unwatched episodes: overview and still are hidden behind "Show" on season and episode cards |

Existing `watchRegion`/`watchProviderIds` stay where they are.

- Actions `getPreferences()`/`setPreferences(input)` in `src/lib/actions/preferences.ts` (library
  action rules: zod first, `currentUserId()`, `{ error: "unauthenticated" }`, upsert). Genre ids are
  checked against TMDB's catalogue; unknown ids are dropped, not refused.
- UI: `/profiles` gains "Preferences" and "Security" sections (`features/profiles/`); HeroUI through
  the MCP docs; all strings en + ar.
- Onboarding: after sign-up the client goes to `/welcome` (signed-in only, skippable, static
  metadata, in robots): language, country (the existing where-to-watch country), favourite genres.
  It writes through the same actions; nothing new is stored.
- Export: `GET /api/export` gets a `preferences` section. Account deletion cascades.
- Migration `2026121x_user_preferences`, generated offline with `prisma migrate diff`, applied to
  production with `prisma migrate deploy` before the deploy.

Left out on purpose: rewatch in /pick and a trailer-autoplay switch (no demand yet), usernames and public profiles, avatar upload, email change, two-factor, email
notifications (needs a scheduler), theme sync (theme is device-local by the theme design).

## C. Tuner inside Watch Wave

### Approaches considered

1. **Port Tuner's source into `src/`**: 16k lines on shadcn and its own CSS, against Watch Wave's
   HeroUI, translation and label tests. Weeks of work and publishes private source. Rejected.
2. **Separate origin (subdomain, own Vercel project)**: clean isolation, but "integrated to users"
   then needs cross-site sign-in. Rejected for now.
3. **Chosen: Tuner's own build, served by Watch Wave at `/tuner/`, signed-in users only.** Tuner
   stays one codebase in its own repo; an embed build (`TUNER_EMBED=1`) is copied into
   `public/tuner/`. Only the minified bundle enters the public repo, which the site would serve
   publicly anyway; the source stays private.

### Tuner repo changes (branch `feat/embed`, behind the embed build flag; the Mac app is unchanged)

- Vite `base: '/tuner/'`; service worker, manifest and icons resolved from `import.meta.env.BASE_URL`
  (a worker registered at `/sw.js` would otherwise control all of Watch Wave).
- Proxy prefix: `proxied()`, the HLS rewrite and `/proxy-info` read one constant (`/api/tuner` in the
  embed build, empty otherwise).
- Boot gate: `GET /api/tuner/session` answers `{ userId }` or 401; 401 sends the browser to
  Watch Wave's `/auth`.
- Storage: Tuner's keys are unprefixed and its restore calls `localStorage.clear()`, which would
  wipe Watch Wave's keys on the shared origin. The embed entry installs a namespaced storage
  (`tuner:<userId>:`) and opens IndexedDB `tuner-<userId>`, so two accounts on one browser do not
  share playlists either.
- No FFmpeg on Vercel: the embed build never calls `/probe`, `/transcode`, `/subs`; files the
  browser cannot decode say so. Chromecast LAN address is off.
- A "Back to Watch Wave" entry in the sidebar.

### Watch Wave changes

- `next.config.js`: `/tuner` and `/tuner/` rewrite to `/tuner/index.html`; `/tuner` joins the locale
  rewrite's exclusion and `UNLOCALIZED`. Navbar and avatar menu get "Live TV" (plain anchor, signed
  in only). Not in the sitemap; `/tuner` in `robots.ts`.
- `GET /api/tuner/session` and `GET /api/tuner/proxy` (Node runtime, `maxDuration = 300`):
  - session required (`currentUserId()`), `Sec-Fetch-Site` same-origin, `http`/`https` only;
  - SSRF guard: the host is resolved and private, loopback, link-local and metadata ranges are
    refused, on every redirect hop (followed by hand, 5 at most);
  - upstream cookies are dropped; every answer carries `Content-Security-Policy: sandbox;
    default-src 'none'`, `nosniff`, `no-store`, so a proxied HTML page cannot run on our origin;
  - HLS manifests rewritten as Tuner's proxy does.
- **The relay is off unless `TUNER_PROXY=1`.** It carries third-party video through the owner's
  Vercel account: Vercel's fair-use page lists a "never fair use" group that (from memory, the list
  did not load when checked) includes proxies, a 1080p stream is 2-3 GB an hour against 100 GB a
  month on Hobby, and a continuous MPEG-TS stream is cut at 300 s. Off, Tuner still loads and plays
  what a browser can reach directly (HTTPS with CORS), and shows why a blocked source failed.
  Turning it on is the owner's decision; locally and self-hosted it is one env var.

## Order and gates

A, then B, then C, each on its own branch into `main` with lint, `tsc`, vitest, build, the
behavior harness, and the signed-in harness on a fresh `your-library-dev` Neon branch for B.
