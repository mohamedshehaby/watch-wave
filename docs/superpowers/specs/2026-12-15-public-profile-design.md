# Public profile — design

Date: 2026-12-15. Status: built on `feat/public-profile`.

## What it is

An opt-in public page for a signed-in user at `/u/<token>` (and `/ar/u/<token>`) that shows their taste:
the name, four counts, the top-rated and the recently watched titles. Anyone with the link can open it,
signed in or not. The owner turns it on and off on `/profiles#public-profile`. Off kills the link at once;
on again mints a new link, so old copies stay dead.

## Decisions

- **Approach**: an unguessable token in its own URL, like list sharing (`/l/<token>`) and the calendar feed
  (`/cal/<token>`). No usernames, no directory, nothing indexable.
- **Data**: table `PublicProfile` (`userId` primary key, `token` unique, `createdAt`, cascades from `User`),
  migration `20261215120000_public_profile`, generated offline with `prisma migrate diff`. A table and not a
  `User` column because `getCurrentUser()` selects the whole user row (the CalendarFeed reason). The row
  exists only while the profile is on.
- **Token**: `randomBytes(32)` base64url (43 characters), stored plain so the owner can copy it again,
  checked with `isWellFormedToken` before any query.
- **Actions** (`src/lib/actions/publicProfile.ts`): `getPublicProfileState()` and `setPublicProfile({ enabled })`;
  zod first, then `currentUserId()`, `{ error: "unauthenticated" }` signed out. On is `createMany` with
  `skipDuplicates` then a re-read (a double submit keeps the first token); off is `deleteMany`. No reset
  action: off then on is the reset.
- **Public read** (`src/lib/queries/publicProfile.ts`, not `"use server"`, React `cache`d for the page and
  its metadata): one token lookup with the owner's `name`, then six narrow, indexed reads scoped by the
  owner's id (WATCHED movie and series counts, episode count, rating count, top 12 ratings of 8 or more (`PROFILE_TOP_MIN`) by value then
  date, 12 newest WATCHED titles). The owner's id never leaves the file; ownership is answered as a boolean
  by comparing it with the session's id. Never the email, image, notes, lists or watchlist.
- **No TMDB**: the page is anonymous and uncached, so it uses the stored title and poster snapshots only.
  Episodes are not listed (spoilers, and they store no title).
- **Page**: `force-dynamic`; malformed, unknown and revoked tokens are the same real HTTP 404, so there is
  no `loading.tsx` under `app/[locale]/u/`; `error.tsx` for database failures. Raw `<h1>` "Picks by <name>"
  with the name in `<bdi>`, four `StatTile`s, two `PosterRow`s (each hidden when empty), "Nothing here yet."
  for an empty library, "A profile on Watch Wave", and an owner-only line linking to the account page.
- **Rating badge**: the top-rated cards reuse `features/ratings/RatingBadge.tsx` for the look, but its
  accessible name says "Your rating", which is wrong for a visitor. `PosterRow` items gained an optional
  `ratingLabel`; when set, the badge is hidden from assistive technology and a wrapper named
  "Rated N out of 10" stands in. `/stats` passes no label and renders exactly as before.
- **Metadata**: never throws; generic "Profile" for malformed (no query), unknown or failed; otherwise
  "Picks by <name>" (`buildMetadata` adds "| Watch Wave") with the top-rated poster. Always
  `robots: noindex, nofollow` and `referrer: no-referrer`, `locale` passed, no `path`.
- **Headers**: `next.config.js` sends `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`
  on `/u/:token` and `/ar/u/:token`. Not in `robots.ts` (link previews must work) or the sitemap.
- **Owner UI**: a "Public profile" card between Preferences and Security, in the section menu. The client
  `PublicProfileControl` mirrors `ShareListControl`: a `Switch`, the absolute localized link in a read-only
  `dir="ltr"` field, "Copy link" through `useShareLink()` (this link is meant to be shared, unlike the
  calendar feed's), "Open"; off asks first; optimistic, read-only while pending, `saveFailedToast()` on a
  throw, `router.refresh()` after every answer, and the same `awaiting` guard. A failed server-side read
  (for example an unmigrated database) shows a line instead of the control and never breaks `/profiles`.
- **Export**: `account.publicProfile: true|false`, never the token.
- **i18n**: `account.publicProfile` (section), `account.publicPage` (page, server only),
  `account.client.publicProfile` (control and the error boundary), `account.client.nav.publicProfile`.
  `src/app/[locale]/u/` is owned by the account package in the i18n packages manifest.

## Cost and abuse

One anonymous hit is 7 indexed queries returning at most 25 rows (8 when signed in). The route is not yet
in the Vercel Firewall's single rate-limit rule; the owner should add `/u/*` and `/ar/u/*` to it.

## Tests

Unit: actions (signed out, on twice keeps the token, off), the public read (malformed means no query,
unknown is null, selects never name email or id, no TMDB import), the view (sections, empty rows, the empty
library, the owner note), the section (failure keeps the page up), the control, page metadata, the export
field, and an Arabic render of the view and control. Behavior checks 61 (malformed, both languages) and 61b
(unknown token, needs the migration). Signed-in harness `scripts/visual/signed-in/public-profile.mjs`.
