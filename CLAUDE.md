# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install            # node_modules is often absent after a fresh checkout
npm run dev            # next dev (Turbopack is the default in Next 16)
npm run build          # production build (also the closest thing to a test run)
npm run lint           # eslint . (flat config in eslint.config.mjs; no prettier)
npx tsc --noEmit       # type check (not wired into any script)
npx prisma db push     # sync schema to MongoDB (no migrations dir; Mongo uses push)
npx prisma studio
```

No tests, no CI. Verify changes with lint + tsc + build. Deployed on Vercel.

## Stack

Next.js 16 App Router, React 19, TypeScript 5.9 (strict, `@/*` -> `./src/*`), npm, Prisma 6 + MongoDB, NextAuth v4 (JWT strategy, Google/GitHub/credentials), TanStack React Query 5, Zod 4 + react-hook-form, Swiper 14.

**UI library:** HeroUI v3 (`@heroui/react` + `@heroui/styles`) on Tailwind 4. When touching UI, use the `heroui-react` skill and the heroui-react MCP tools; never write HeroUI v3 API from memory.

Version ceilings, do not bump past without checking: Prisma 6 (Prisma 7 has no MongoDB support), ESLint 9 (eslint-config-next 16 plugins crash on ESLint 10), TypeScript 5.x (typescript-eslint refuses TS 7 and tsgo cannot resolve `swiper/css` imports).

## Layout

- `src/app/` routes: `/`, `/movies?list=`, `/movies/[id]`, `/series?list=`, `/series/[id]`, `/auth`, `/profiles`, `/api/auth/[...nextauth]`.
- `src/app/paths.ts` builds all internal hrefs. Use `paths.*()`, not string literals.
- `src/features/{auth,media,mediaDetails,profiles}` feature modules; `src/components/` shared UI; `src/lib/{queries,auth,actions,db,types}`.
- No middleware. Route protection is per-page via `getCurrentUser()` in `src/lib/queries/apiAuth.ts` (server action, React `cache`d, redirects to `/auth`); the client hook `useCurrentUser` holds the loading state until hydration to avoid a React #418 mismatch on `/profiles`.
- HeroUI `Link` has no router: `src/providers/AriaRouterProvider.tsx` wires `RouterProvider` to `router.push`. Remove it and every HeroUI link becomes a full page load.
- Navbar and Pagination are hand-built (HeroUI v3 has neither); the dropdown backdrop blur is `DropdownBackdrop.tsx`.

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

Dark mode only: `<html className="dark">`. `src/app/globals.css` pins HeroUI's dark tokens (`--surface`, `--field-*`, `--default`, `--accent` = `#e50914`, `--backdrop`) to the values the old NextUI theme produced; change those and the whole app shifts. Body `bg-zinc-900`. `images.unoptimized: true` in `next.config.js`.

## Known quirks (do not "fix" as a side effect of unrelated work)

- `fetcher()` builds `?&key=value` and callers already append `?language=...`, producing double `?` URLs that TMDB tolerates.
- `createAccount.ts` imports `signIn` from `next-auth/react` inside a server action.
- `movies/page.tsx` and `series/page.tsx` use `// @ts-ignore` for the endpoint lookup.
- `logging.fetches.fullUrl: true` prints TMDB URLs with the API key in dev logs.

## Git

Feature branches, PR to `main`. Never commit directly to `main`.
