# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install            # node_modules is often absent after a fresh checkout
npm run dev            # next dev --turbo
npm run build          # production build (also the closest thing to a test run)
npm run lint           # next lint (eslint next/core-web-vitals only; no prettier)
npx tsc --noEmit       # type check (not wired into any script)
npx prisma db push     # sync schema to MongoDB (no migrations dir; Mongo uses push)
npx prisma studio
```

No tests, no CI. Verify changes with lint + tsc + build. Deployed on Vercel.

## Stack

Next.js 14 App Router, React 18, TypeScript (strict, `@/*` -> `./src/*`), npm, Prisma + MongoDB, NextAuth v4 (JWT strategy, Google/GitHub/credentials), TanStack React Query 5, Zod + react-hook-form, Swiper.

**UI library:** currently NextUI v2 (`@nextui-org/react`) + Tailwind 3. Migration to HeroUI v3 (Tailwind v4) is planned. When touching UI, use the `heroui-react` / `heroui-migration` skills and the heroui-react MCP tools; never write HeroUI v3 API from memory.

## Layout

- `src/app/` routes: `/`, `/movies?list=`, `/movies/[id]`, `/series?list=`, `/series/[id]`, `/auth`, `/profiles`, `/api/auth/[...nextauth]`.
- `src/app/paths.ts` builds all internal hrefs. Use `paths.*()`, not string literals.
- `src/features/{auth,media,mediaDetails,profiles}` feature modules; `src/components/` shared UI; `src/lib/{queries,auth,actions,db,types}`.
- No middleware. Route protection is per-page via `getCurrentUser()` in `src/lib/queries/apiAuth.ts` (server-only, React `cache`d, redirects to `/auth`).

## Data flow

- TMDB fetched only in Server Components via `fetcher()` in `src/lib/queries/fetchClient.ts` (24h `revalidate`). `apiMovies.ts` / `apiSeries.ts` map raw TMDB responses to `src/lib/types` and resolve genre ids to names (extra genre-list fetch per call, sliced to 3).
- Valid `?list=` values come from `moviesEndpoints` / `seriesEndpoints` in `src/lib/queries/apiEndPoints.ts`; unknown list -> `notFound()`.
- Home page is `force-dynamic`.
- React Query global `staleTime` is 10s; `useCurrentUser` uses `Infinity`.

## Env vars

```
DATABASE_URL, NEXTAUTH_SECRET, GITHUB_ID, GITHUB_SECRET,
GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, TMDB_API_KEY, TMBD_BASE_URL
```

`TMBD_BASE_URL` is misspelled on purpose (matches `.env` and Vercel). Do not rename it. `NEXTAUTH_JWT_SECRET` and `TMBD_IMAGE_BASE_URL` exist in `.env` but are unused; image URLs are hardcoded to `https://image.tmdb.org/t/p/...` in `MediaCard.tsx` and `Billboard.tsx`.

## Styling

Dark mode only: `<html className="dark">`, only a `dark` NextUI theme is defined. Primary `#e50914` (Netflix red), body `bg-zinc-900`. `images.unoptimized: true` in `next.config.js`.

## Known quirks (do not "fix" as a side effect of unrelated work)

- `fetcher()` builds `?&key=value` and callers already append `?language=...`, producing double `?` URLs that TMDB tolerates.
- `src/lib/db/index.ts` exports a module-scope `PrismaClient`; the singleton helper there is unused and has a typo.
- `createAccount.ts` imports `signIn` from `next-auth/react` inside a server action.
- `movies/page.tsx` and `series/page.tsx` use `// @ts-ignore` for the endpoint lookup.
- `logging.fetches.fullUrl: true` prints TMDB URLs with the API key in dev logs.

## Git

Feature branches, PR to `main`. Never commit directly to `main`.
