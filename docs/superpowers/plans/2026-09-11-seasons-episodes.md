# Seasons and Episodes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a season picker to the series detail page, a `/series/[id]/season/[n]` page listing that season's episodes, and a `/series/[id]/season/[n]/episode/[e]` page with still, facts, guest stars and previous/next navigation, all backed by typed TMDB modules and covered by unit tests and the visual harness.

**Architecture:** `lib/tmdb/seasons.ts` maps `/tv/{id}/season/{n}` and `/tv/{id}/season/{n}/episode/{e}` into `SeasonDetails` and `EpisodeDetails`, reusing `mapCastMember` from `credits.ts` for guest stars. UI lives in `features/series/`: `SeasonPicker` (server, renders from the season list already on `TvShowDetails`, so it needs no extra fetch), `EpisodeCard` + `EpisodeList` (server, vertical list), composed by `SeasonView` and `EpisodeView`. A shared `Breadcrumbs` wrapper over HeroUI v3's `Breadcrumbs` lands in `features/common/`. The two routes each get `page.tsx`, `loading.tsx` and `error.tsx`.

**Tech Stack:** Next 16 App Router, React 19, TypeScript 5.9, Tailwind 4, HeroUI v3 (`Breadcrumbs`, `Skeleton`), Vitest + RTL, Playwright harness in `scripts/visual/`.

**Spec:** `docs/superpowers/specs/2026-09-11-media-domains-design.md` — section 2 row 3 (Seasons and episodes), section 3.2 (`features/series`, `lib/tmdb/series.ts`, `lib/types/series.ts`, `features/common/Breadcrumbs`), section 4 rows `/series/[id]`, `/series/[id]/season/[n]`, `/series/[id]/season/[n]/episode/[e]`, section 7 (tests), section 8 (season 0 risk).

## Global Constraints

- Branch off `main` (`f14587a` or later): `git checkout -b feat/seasons-episodes main`. Never commit to `main`. **The branch already exists and this plan file is already committed to it** — check out the existing branch rather than recreating it.
- Env var names stay exactly `TMBD_BASE_URL`, `TMBD_IMAGE_BASE_URL`, `TMDB_API_KEY`. The `TMBD` misspelling is deliberate; do not "fix" it.
- `MediaType` is `"movie" | "tv"`. Every internal href comes from `src/app/paths.ts`. `paths.season(seriesId, n)` and `paths.episode(seriesId, n, e)` **already exist and are already unit-tested** in `src/app/paths.test.ts` — do not add or rename them.
- Nothing outside `src/lib/tmdb` imports `src/lib/tmdb/types.raw.ts`. Domain types are imported from the barrel `@/lib/types`.
- Component naming: `*Hero` top banner, `*View` page-level composition, `*Row` horizontal scroller, `*List` vertical list, `*Grid` paginated grid, `*Card` a single item, `*Picker` a selector.
- Required vs optional data (spec section 4): for `/season/[n]`, series details **and** season details are both required (404 → `notFound()`, other errors → route `error.tsx`); for `/episode/[e]`, episode and season details are required; episode videos are out of scope for this sub-project (spec lists them optional; deferred, see Self-review).
- **`src/components/Heading.tsx` only implements `as="h2"`.** `as="h1"`, `"h3"`–`"h6"` render an *empty element and silently drop their children*. Page titles in this sub-project MUST use a raw `<h1>`, exactly as `PersonHero.tsx` does. Never write `<Heading as="h1">`.
- Season 0 (Specials) is never listed by `SeasonPicker` (spec section 8). The routes themselves stay reachable; an unknown season or episode maps TMDB 404 to `notFound()`.
- Existing pages stay pixel-identical except the one intentional change: `/series/[id]` gains a "Seasons" section as the first child of its `Container`, above the Cast row. Re-baseline `series-51025-*` for that change only, in Task 7, after inspecting the diff PNGs. `movies-969681-*` must NOT change.
- Commit after every task with the message given; trailer on every commit:
  ```
  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
  ```
- Verification at the end of every task: `npm run lint && npx tsc --noEmit && npm test -- --run`. Tasks 2, 5, 6, 7 also `npm run build`. Note `npm test` alone starts Vitest in watch mode — always pass `-- --run`. There is no `typecheck` script; use `npx tsc --noEmit`.
- Stage explicit paths only; verify with `git show --stat HEAD`. Never run `git reset`, `git rebase`, `git commit --amend` or any history rewrite on this branch.
- Project path contains a space: always quote `"/Users/moshehaby/Projects/Next JS/watch-wave"`.

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `src/lib/tmdb/types.raw.ts` | + `RawEpisode`, `RawSeasonDetails`, `RawEpisodeDetails` | 1 |
| `src/lib/types/series.ts` | + `Episode`, `SeasonDetails`, `EpisodeDetails` | 1 |
| `src/lib/tmdb/seasons.ts`, `seasons.test.ts` | `mapEpisode`, `mapSeasonDetails`, `mapEpisodeDetails`, `getSeasonDetails`, `getEpisodeDetails` | 1 |
| `src/lib/tmdb/__fixtures__/tv-season-1399-1.json`, `tv-episode-1399-1-1.json` | recorded season and episode | 1 |
| `src/features/series/SeasonPicker.tsx`, `SeasonPicker.test.tsx` | season grid on the series detail page | 2 |
| `src/features/series/SeriesDetailsView.tsx` | + Seasons section | 2 |
| `src/features/common/Breadcrumbs.tsx`, `Breadcrumbs.test.tsx` | HeroUI Breadcrumbs wrapper | 3 |
| `src/features/series/EpisodeCard.tsx`, `EpisodeList.tsx`, `EpisodeList.test.tsx` | episode list | 4 |
| `src/features/series/SeasonView.tsx` | season composition, data fetching | 5 |
| `src/app/series/[id]/season/[seasonNumber]/page.tsx`, `loading.tsx`, `error.tsx` | season route | 5 |
| `src/features/people/CastRow.tsx`, `CastRow.test.tsx` | + optional `title` prop | 6 |
| `src/features/series/EpisodeView.tsx` | episode composition, prev/next | 6 |
| `src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/page.tsx`, `loading.tsx`, `error.tsx` | episode route | 6 |
| `scripts/visual/shoot.mjs`, `behavior.mjs`, `README.md`, `baseline/*` | + 2 pages, 2 behavior checks, re-baseline | 7 |
| `CLAUDE.md` | routes + Heading caveat | 8 |

---

### Task 1: Season and episode types and `lib/tmdb/seasons.ts`

**Files:**
- Modify: `src/lib/tmdb/types.raw.ts`, `src/lib/types/series.ts`
- Create: `src/lib/tmdb/seasons.ts`, `src/lib/tmdb/seasons.test.ts`, `src/lib/tmdb/__fixtures__/tv-season-1399-1.json`, `src/lib/tmdb/__fixtures__/tv-episode-1399-1-1.json`

**Interfaces:**
- Consumes: `tmdbFetch` (`@/lib/tmdb/client`), `mapCastMember` (`@/lib/tmdb/credits`), `Season` and `CastMember` (`@/lib/types`), `RawCastMember` (`./types.raw`).
- Produces:
  ```ts
  // @/lib/types
  export interface Episode {
    id: number; name: string; overview: string; episodeNumber: number; seasonNumber: number;
    airDate: string | null; runtime: number | null; stillPath: string | null; rating: number;
  }
  export interface SeasonDetails extends Season { episodes: Episode[] }
  export interface EpisodeDetails extends Episode { guestStars: CastMember[] }
  // @/lib/tmdb/seasons
  export const GUEST_STAR_LIMIT = 12;
  export function mapEpisode(raw: RawEpisode): Episode
  export function mapSeasonDetails(raw: RawSeasonDetails): SeasonDetails
  export function mapEpisodeDetails(raw: RawEpisodeDetails, limit?: number): EpisodeDetails
  export async function getSeasonDetails(seriesId: string | number, seasonNumber: string | number): Promise<SeasonDetails>
  export async function getEpisodeDetails(seriesId: string | number, seasonNumber: string | number, episodeNumber: string | number): Promise<EpisodeDetails>
  ```

**Why a new module rather than appending to `series.ts`:** `credits.ts` already set the precedent of a focused TMDB module that the spec's 3.2 sketch folded into `movies.ts`/`series.ts`. Seasons and episodes are a coherent unit with their own mappers and fixtures; keeping them out of `series.ts` leaves that file focused on the show itself. Recorded as a deviation in Self-review.

**Why series 1399 for fixtures:** the repo's series baseline id, `51025`, is *Paradise Hotel* — 22 seasons, 48 episodes in season 1, and `guest_stars: []` on S1E1, so it exercises none of the episode page's interesting fields. `1399` (*Game of Thrones*) season 1 has 10 episodes, every one with a still and a runtime, and S1E1 carries 21 guest stars. Verified against live TMDB on 2026-09-11.

- [ ] **Step 1: Record fixtures**

```bash
set -a; . ./.env; set +a
F=src/lib/tmdb/__fixtures__
curl -s "$TMBD_BASE_URL/tv/1399/season/1?api_key=$TMDB_API_KEY&language=en-US" > $F/tv-season-1399-1.json
curl -s "$TMBD_BASE_URL/tv/1399/season/1/episode/1?api_key=$TMDB_API_KEY&language=en-US" > $F/tv-episode-1399-1-1.json
grep -l "$TMDB_API_KEY" $F/* && echo LEAK || echo "fixtures clean"
node -e '
const s=require("./src/lib/tmdb/__fixtures__/tv-season-1399-1.json");
const e=require("./src/lib/tmdb/__fixtures__/tv-episode-1399-1-1.json");
console.log("season episodes:", s.episodes.length, "| season_number:", s.season_number);
console.log("episode guest_stars:", e.guest_stars.length, "| runtime:", e.runtime, "| still:", !!e.still_path);'
```
Expected: `season episodes: 10 | season_number: 1` and `episode guest_stars: 21 | runtime: 62 | still: true`, and `fixtures clean`. If the counts differ, TMDB data drifted — keep the recorded files and adjust the literal numbers in the Step 4 test to match what you recorded, since the tests assert against the fixture, not against a remembered value.

- [ ] **Step 2: Add raw types** (append to `src/lib/tmdb/types.raw.ts`)

```ts
/** One entry of /tv/{id}/season/{n}.episodes, and the base of a single-episode response. */
export interface RawEpisode {
  id: number;
  name: string;
  overview: string;
  episode_number: number;
  season_number: number;
  air_date: string | null;
  runtime: number | null;
  still_path: string | null;
  vote_average: number;
}

/** GET /tv/{id}/season/{n}. Note: no episode_count field — derive it from episodes.length. */
export interface RawSeasonDetails {
  id: number;
  name: string;
  overview: string;
  season_number: number;
  air_date: string | null;
  poster_path: string | null;
  episodes: RawEpisode[];
}

/** GET /tv/{id}/season/{n}/episode/{e}. guest_stars share RawCastMember's shape plus extra fields we ignore. */
export interface RawEpisodeDetails extends RawEpisode {
  guest_stars: RawCastMember[];
}
```

- [ ] **Step 3: Add domain types** (append to `src/lib/types/series.ts`)

The file already imports `MediaSummary` and `ProductionCompany` from `./common`; widen that import to include `CastMember`, then append:

```ts
export interface Episode {
  id: number;
  name: string;
  overview: string;
  episodeNumber: number;
  seasonNumber: number;
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
  rating: number;
}

export interface SeasonDetails extends Season {
  episodes: Episode[];
}

export interface EpisodeDetails extends Episode {
  guestStars: CastMember[];
}
```

The import line at the top of `src/lib/types/series.ts` becomes:
```ts
import { CastMember, MediaSummary, ProductionCompany } from "./common";
```
`src/lib/types/index.ts` already does `export * from "./series";` — no barrel change needed.

- [ ] **Step 4: Write the failing seasons test**

`src/lib/tmdb/seasons.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import seasonFixture from "./__fixtures__/tv-season-1399-1.json";
import episodeFixture from "./__fixtures__/tv-episode-1399-1-1.json";
import {
  GUEST_STAR_LIMIT,
  getEpisodeDetails,
  getSeasonDetails,
  mapEpisode,
  mapEpisodeDetails,
  mapSeasonDetails,
} from "@/lib/tmdb/seasons";
import type { RawEpisodeDetails, RawSeasonDetails } from "@/lib/tmdb/types.raw";

const rawSeason = seasonFixture as unknown as RawSeasonDetails;
const rawEpisode = episodeFixture as unknown as RawEpisodeDetails;

afterEach(() => vi.unstubAllGlobals());

describe("mapEpisode", () => {
  it("maps snake_case fields onto the domain shape", () => {
    const raw = rawSeason.episodes[0];
    expect(mapEpisode(raw)).toEqual({
      id: raw.id,
      name: raw.name,
      overview: raw.overview,
      episodeNumber: raw.episode_number,
      seasonNumber: raw.season_number,
      airDate: raw.air_date,
      runtime: raw.runtime,
      stillPath: raw.still_path,
      rating: raw.vote_average,
    });
  });

  it("keeps a null runtime, still and air date as null", () => {
    const raw = { ...rawSeason.episodes[0], runtime: null, still_path: null, air_date: null };
    const episode = mapEpisode(raw);
    expect(episode.runtime).toBeNull();
    expect(episode.stillPath).toBeNull();
    expect(episode.airDate).toBeNull();
  });
});

describe("mapSeasonDetails", () => {
  it("maps the season and every episode, ordered by episode number", () => {
    const season = mapSeasonDetails(rawSeason);
    expect(season.seasonNumber).toBe(1);
    expect(season.name).toBe(rawSeason.name);
    expect(season.posterPath).toBe(rawSeason.poster_path);
    expect(season.airDate).toBe(rawSeason.air_date);
    expect(season.episodes).toHaveLength(rawSeason.episodes.length);
    expect(season.episodes.map((e) => e.episodeNumber)).toEqual(
      [...season.episodes.map((e) => e.episodeNumber)].sort((a, b) => a - b),
    );
  });

  it("derives episodeCount from the episodes array, since TMDB omits it here", () => {
    expect(rawSeason).not.toHaveProperty("episode_count");
    expect(mapSeasonDetails(rawSeason).episodeCount).toBe(rawSeason.episodes.length);
  });
});

describe("mapEpisodeDetails", () => {
  it("maps guest stars through the shared cast mapper and caps them", () => {
    const episode = mapEpisodeDetails(rawEpisode);
    expect(GUEST_STAR_LIMIT).toBe(12);
    expect(episode.guestStars.length).toBeLessThanOrEqual(GUEST_STAR_LIMIT);
    expect(episode.guestStars.length).toBeGreaterThan(0);

    // guestStars[0] is the LOWEST-order guest star, which need not be guest_stars[0].
    const first = [...rawEpisode.guest_stars].sort((a, b) => a.order - b.order)[0];
    expect(episode.guestStars[0]).toEqual({
      id: first.id,
      name: first.name,
      character: first.character ?? null,
      profilePath: first.profile_path,
      order: first.order,
    });
  });

  it("sorts guest stars by order and honours an explicit limit", () => {
    const episode = mapEpisodeDetails(rawEpisode, 3);
    expect(episode.guestStars).toHaveLength(3);
    expect(episode.guestStars.map((g) => g.order)).toEqual(
      [...episode.guestStars.map((g) => g.order)].sort((a, b) => a - b),
    );
  });

  it("tolerates a missing guest_stars array", () => {
    const { guest_stars: _g, ...raw } = rawEpisode;
    expect(mapEpisodeDetails(raw as RawEpisodeDetails).guestStars).toEqual([]);
  });
});

describe("getters", () => {
  it("getSeasonDetails hits /tv/:id/season/:n", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawSeason });
    vi.stubGlobal("fetch", fetchMock);
    const season = await getSeasonDetails(1399, 1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/1399/season/1");
    expect(season.episodes).toHaveLength(rawSeason.episodes.length);
  });

  it("getEpisodeDetails hits /tv/:id/season/:n/episode/:e and accepts string ids", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawEpisode });
    vi.stubGlobal("fetch", fetchMock);
    const episode = await getEpisodeDetails("1399", "1", "1");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/1399/season/1/episode/1");
    expect(episode.episodeNumber).toBe(rawEpisode.episode_number);
  });
});
```

- [ ] **Step 5: Run, expect failure**

Run: `npm test -- --run src/lib/tmdb/seasons.test.ts`
Expected: FAIL, cannot resolve `@/lib/tmdb/seasons`.

- [ ] **Step 6: Implement `seasons.ts`**

`src/lib/tmdb/seasons.ts`:
```ts
import { tmdbFetch } from "./client";
import { mapCastMember } from "./credits";
import type { RawEpisode, RawEpisodeDetails, RawSeasonDetails } from "./types.raw";
import type { Episode, EpisodeDetails, SeasonDetails } from "@/lib/types";

export const GUEST_STAR_LIMIT = 12;

export function mapEpisode(raw: RawEpisode): Episode {
  return {
    id: raw.id,
    name: raw.name,
    overview: raw.overview,
    episodeNumber: raw.episode_number,
    seasonNumber: raw.season_number,
    airDate: raw.air_date,
    runtime: raw.runtime,
    stillPath: raw.still_path,
    rating: raw.vote_average,
  };
}

export function mapSeasonDetails(raw: RawSeasonDetails): SeasonDetails {
  const episodes = [...raw.episodes]
    .sort((a, b) => a.episode_number - b.episode_number)
    .map(mapEpisode);

  return {
    id: raw.id,
    name: raw.name,
    overview: raw.overview,
    seasonNumber: raw.season_number,
    // TMDB's season response has no episode_count; the array is the source of truth.
    episodeCount: episodes.length,
    airDate: raw.air_date,
    posterPath: raw.poster_path,
    episodes,
  };
}

export function mapEpisodeDetails(
  raw: RawEpisodeDetails,
  limit = GUEST_STAR_LIMIT,
): EpisodeDetails {
  return {
    ...mapEpisode(raw),
    guestStars: [...(raw.guest_stars ?? [])]
      .sort((a, b) => a.order - b.order)
      .slice(0, limit)
      .map(mapCastMember),
  };
}

export async function getSeasonDetails(
  seriesId: string | number,
  seasonNumber: string | number,
): Promise<SeasonDetails> {
  return mapSeasonDetails(
    await tmdbFetch<RawSeasonDetails>(`/tv/${seriesId}/season/${seasonNumber}`),
  );
}

export async function getEpisodeDetails(
  seriesId: string | number,
  seasonNumber: string | number,
  episodeNumber: string | number,
): Promise<EpisodeDetails> {
  return mapEpisodeDetails(
    await tmdbFetch<RawEpisodeDetails>(
      `/tv/${seriesId}/season/${seasonNumber}/episode/${episodeNumber}`,
    ),
  );
}
```

Note: `mapCast` in `credits.ts` takes a `RawCredits` object (`{ id, cast }`), not a bare array, so guest stars go through `mapCastMember` with the sort and slice applied here.

- [ ] **Step 7: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`
Expected: all suites pass, no lint or type errors.

```bash
git add src/lib/tmdb/types.raw.ts src/lib/types/series.ts src/lib/tmdb/seasons.ts src/lib/tmdb/seasons.test.ts src/lib/tmdb/__fixtures__/tv-season-1399-1.json src/lib/tmdb/__fixtures__/tv-episode-1399-1-1.json
git commit -m "feat(tmdb): season and episode details with guest stars"
```

---

### Task 2: `SeasonPicker` and the Seasons section on the series detail page

**Files:**
- Create: `src/features/series/SeasonPicker.tsx`, `src/features/series/SeasonPicker.test.tsx`
- Modify: `src/features/series/SeriesDetailsView.tsx`

**Interfaces:**
- Consumes: `Season` (`@/lib/types`), `posterUrl` (`@/lib/tmdb/images`), `formatDate` (`@/lib/utils`), `paths.season`, `Heading` (`@/components/Heading`).
- Produces:
  ```tsx
  <SeasonPicker seriesId={string | number} seasons={Season[]} />   // server; renders nothing when no season survives filtering
  ```

`SeasonPicker` needs **no fetch**: `getTvShowDetails` already returns `seasons: Season[]` on `TvShowDetails`. It therefore renders outside any `Suspense`, unlike the Cast and Videos sections.

- [ ] **Step 1: Write the failing test**

`src/features/series/SeasonPicker.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SeasonPicker from "@/features/series/SeasonPicker";
import type { Season } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const season = (over: Partial<Season>): Season => ({
  id: 3624,
  name: "Season 1",
  overview: "Trouble is brewing in the Seven Kingdoms of Westeros.",
  seasonNumber: 1,
  episodeCount: 10,
  airDate: "2011-04-17",
  posterPath: "/p.jpg",
  ...over,
});

describe("SeasonPicker", () => {
  it("renders nothing when there are no seasons", () => {
    const { container } = render(<SeasonPicker seriesId={1399} seasons={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("omits season 0 (Specials) and renders nothing if it was the only season", () => {
    const { container } = render(
      <SeasonPicker seriesId={1399} seasons={[season({ seasonNumber: 0, name: "Specials" })]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one link per season with episode count and year, sorted ascending", () => {
    render(
      <SeasonPicker
        seriesId={1399}
        seasons={[
          season({ seasonNumber: 0, name: "Specials" }),
          season({ id: 2, seasonNumber: 2, name: "Season 2", episodeCount: 8, airDate: "2012-04-01" }),
          season({ id: 1, seasonNumber: 1, name: "Season 1" }),
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Seasons" })).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/series/1399/season/1");
    expect(links[1]).toHaveAttribute("href", "/series/1399/season/2");
    expect(screen.queryByText("Specials")).not.toBeInTheDocument();
    expect(screen.getByText("10 episodes")).toBeInTheDocument();
    expect(screen.getByText("8 episodes")).toBeInTheDocument();
    expect(screen.getByText("2011")).toBeInTheDocument();
    expect(screen.getByText("2012")).toBeInTheDocument();
  });

  it("renders a poster at w342 and falls back to the season name when there is none", () => {
    render(
      <SeasonPicker
        seriesId={1399}
        seasons={[season({}), season({ id: 2, seasonNumber: 2, name: "Season 2", posterPath: null })]}
      />,
    );
    expect(screen.getByRole("img", { name: "Season 1" })).toHaveAttribute(
      "src",
      "https://image.tmdb.org/t/p/w342/p.jpg",
    );
    expect(screen.queryByRole("img", { name: "Season 2" })).not.toBeInTheDocument();
  });

  it("writes a singular label for a one-episode season and omits an unknown year", () => {
    render(
      <SeasonPicker seriesId={1399} seasons={[season({ episodeCount: 1, airDate: null })]} />,
    );
    expect(screen.getByText("1 episode")).toBeInTheDocument();
    expect(screen.queryByText("2011")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/series`
Expected: FAIL, cannot resolve `@/features/series/SeasonPicker`.

- [ ] **Step 3: Implement `SeasonPicker.tsx`**

```tsx
import React from "react";
import Image from "next/image";
import Link from "next/link";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import { posterUrl } from "@/lib/tmdb/images";
import type { Season } from "@/lib/types";

function SeasonPicker({
  seriesId,
  seasons,
}: {
  seriesId: string | number;
  seasons: Season[];
}) {
  // Season 0 holds Specials; the spec keeps it out of the picker.
  const listed = seasons
    .filter((s) => s.seasonNumber > 0)
    .sort((a, b) => a.seasonNumber - b.seasonNumber);

  if (listed.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Seasons</Heading>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 scrollbar-none">
        {listed.map((season) => {
          const src = posterUrl(season.posterPath, "w342");
          const year = season.airDate ? season.airDate.slice(0, 4) : null;

          return (
            <li key={season.id} className="shrink-0">
              <Link
                href={paths.season(seriesId, season.seasonNumber)}
                className="group flex w-[160px] shrink-0 flex-col gap-2 text-foreground"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[14px] bg-[#27272a] shadow-nextui-md">
                  {src ? (
                    <Image
                      fill
                      sizes="160px"
                      alt={season.name}
                      className="object-cover brightness-90 transition group-hover:scale-105 group-hover:brightness-100"
                      src={src}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center px-2 text-center text-sm font-semibold text-white/50">
                      {season.name}
                    </span>
                  )}
                </div>
                <div className="flex flex-col">
                  <span className="truncate text-sm font-medium text-white/90">
                    {season.name}
                  </span>
                  <span className="truncate text-xs text-white/60">
                    {season.episodeCount === 1
                      ? "1 episode"
                      : `${season.episodeCount} episodes`}
                  </span>
                  {year && <span className="truncate text-xs text-white/40">{year}</span>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default SeasonPicker;
```

`scrollbar-none` is the same HeroUI utility `CastRow.tsx` and `Pagination.tsx` already use; it hides the scrollbar while keeping horizontal scroll.

- [ ] **Step 4: Wire it into `SeriesDetailsView.tsx`**

Add the import alongside the existing feature imports:
```tsx
import SeasonPicker from "@/features/series/SeasonPicker";
```
Then insert the picker as the **first child of `Container`**, immediately above the existing Cast `Suspense`. It takes no `Suspense` because `show.seasons` is already loaded:
```tsx
      <Container className="flex flex-col gap-4 lg:gap-12 ">
        <SeasonPicker seriesId={id} seasons={show.seasons} />

        <Suspense fallback={<CastRowSkeleton />}>
          <SeriesCast id={id} />
        </Suspense>
```
Change nothing else in the file — `MovieDetailsView.tsx` must stay untouched so `movies-969681-*` baselines do not move.

- [ ] **Step 5: Run tests, lint, tsc, build; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit && npm run build`
Expected: all pass; the route table is unchanged at 10 routes (no new route yet).

```bash
git add src/features/series/SeasonPicker.tsx src/features/series/SeasonPicker.test.tsx src/features/series/SeriesDetailsView.tsx
git commit -m "feat(series): season picker on the series detail page"
```

---

### Task 3: `Breadcrumbs`

**Files:**
- Create: `src/features/common/Breadcrumbs.tsx`, `src/features/common/Breadcrumbs.test.tsx`

**Interfaces:**
- Consumes: `Breadcrumbs` from `@heroui/react` (confirmed present in `@heroui/react@3.2.5` as a compound component: `Breadcrumbs` root with `Breadcrumbs.Item`; `Item` extends HeroUI `LinkProps`, so it takes `href`).
- Produces:
  ```tsx
  export interface Crumb { label: string; href?: string }
  <Breadcrumbs items={Crumb[]} />   // "use client"; the last item renders as the current page, without a link
  ```

Name the file's default export `Breadcrumbs` and import the HeroUI primitive under an alias so the two do not collide. Because `Breadcrumbs.Item` is a React Aria link, client-side navigation depends on `src/providers/AriaRouterProvider.tsx`, which is already mounted in `src/providers/providers.tsx` — no extra wiring.

- [ ] **Step 1: Write the failing test**

`src/features/common/Breadcrumbs.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Breadcrumbs from "@/features/common/Breadcrumbs";

describe("Breadcrumbs", () => {
  it("renders nothing when there are no items", () => {
    const { container } = render(<Breadcrumbs items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links every item that has an href and leaves the last one unlinked", () => {
    render(
      <Breadcrumbs
        items={[
          { label: "Game of Thrones", href: "/series/1399" },
          { label: "Season 1", href: "/series/1399/season/1" },
          { label: "Winter Is Coming" },
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: "Game of Thrones" })).toHaveAttribute(
      "href",
      "/series/1399",
    );
    expect(screen.getByRole("link", { name: "Season 1" })).toHaveAttribute(
      "href",
      "/series/1399/season/1",
    );
    expect(screen.getByText("Winter Is Coming")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Winter Is Coming" })).not.toBeInTheDocument();
  });

  it("exposes a navigation landmark", () => {
    render(<Breadcrumbs items={[{ label: "Series", href: "/series" }, { label: "Now" }]} />);
    expect(screen.getByRole("navigation")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/common/Breadcrumbs.test.tsx`
Expected: FAIL, cannot resolve `@/features/common/Breadcrumbs`.

- [ ] **Step 3: Implement `Breadcrumbs.tsx`**

```tsx
"use client";
import React from "react";
import { Breadcrumbs as HeroBreadcrumbs } from "@heroui/react";

export interface Crumb {
  label: string;
  href?: string;
}

function Breadcrumbs({ items }: { items: Crumb[] }) {
  if (items.length === 0) return null;

  return (
    <HeroBreadcrumbs className="text-sm text-white/60">
      {items.map((item) => (
        <HeroBreadcrumbs.Item key={`${item.label}-${item.href ?? "current"}`} href={item.href}>
          {item.label}
        </HeroBreadcrumbs.Item>
      ))}
    </HeroBreadcrumbs>
  );
}

export default Breadcrumbs;
```

Two things about HeroUI's rendering are unverified; in both cases **the tests state the binding intent and the markup bends to them, never the reverse**:

1. If the rendered markup exposes no `navigation` role, the third test fails. Wrap the component in `<nav aria-label="Breadcrumb">…</nav>` rather than weakening the test — the landmark is what makes the trail useful to screen readers.
2. If `Breadcrumbs.Item` renders a link even when `href` is undefined, the second test fails on the last crumb. Restructure so the current-page crumb is not a link — for example render its label as a plain `<span className="text-white/90">` inside the `Item`, or emit the final crumb outside `Item` entirely. Do not give the last crumb a self-referential `href` to make the test pass.

- [ ] **Step 4: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/features/common/Breadcrumbs.tsx src/features/common/Breadcrumbs.test.tsx
git commit -m "feat(common): breadcrumbs wrapper over HeroUI Breadcrumbs"
```

---

### Task 4: `EpisodeCard` and `EpisodeList`

**Files:**
- Create: `src/features/series/EpisodeCard.tsx`, `src/features/series/EpisodeList.tsx`, `src/features/series/EpisodeList.test.tsx`

**Interfaces:**
- Consumes: `Episode` (`@/lib/types`), `stillUrl` (`@/lib/tmdb/images`), `formatDate` (`@/lib/utils`), `paths.episode`, `Heading`.
- Produces:
  ```tsx
  <EpisodeCard seriesId={string | number} episode={Episode} />   // server; next/link to paths.episode
  <EpisodeList seriesId={string | number} episodes={Episode[]} /> // server; renders nothing when empty
  ```

`formatDate` returns `string | null` (it rejects malformed and rolled-over dates), so every call site must tolerate `null`. `stillUrl` accepts only `"w300" | "original"` and returns `string | null`.

- [ ] **Step 1: Write the failing test**

`src/features/series/EpisodeList.test.tsx`:
```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import EpisodeList from "@/features/series/EpisodeList";
import type { Episode } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const episode = (over: Partial<Episode>): Episode => ({
  id: 63056,
  name: "Winter Is Coming",
  overview: "Jon Arryn, the Hand of the King, is dead.",
  episodeNumber: 1,
  seasonNumber: 1,
  airDate: "2011-04-17",
  runtime: 62,
  stillPath: "/s.jpg",
  rating: 8.2,
  ...over,
});

describe("EpisodeList", () => {
  it("renders nothing for an empty season", () => {
    const { container } = render(<EpisodeList seriesId={1399} episodes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a heading and one link per episode with number, title and still", () => {
    render(
      <EpisodeList
        seriesId={1399}
        episodes={[episode({}), episode({ id: 2, episodeNumber: 2, name: "The Kingsroad" })]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Episodes" })).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/series/1399/season/1/episode/1");
    expect(links[1]).toHaveAttribute("href", "/series/1399/season/1/episode/2");
    expect(screen.getByText("Winter Is Coming")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Winter Is Coming" })).toHaveAttribute(
      "src",
      "https://image.tmdb.org/t/p/w300/s.jpg",
    );
  });

  it("shows the episode number, formatted air date, runtime and rating", () => {
    render(<EpisodeList seriesId={1399} episodes={[episode({})]} />);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("April 17, 2011")).toBeInTheDocument();
    expect(screen.getByText("62 min")).toBeInTheDocument();
    expect(screen.getByText("8.2")).toBeInTheDocument();
  });

  it("omits missing facts instead of rendering placeholders", () => {
    render(
      <EpisodeList
        seriesId={1399}
        episodes={[episode({ airDate: null, runtime: null, stillPath: null, overview: "" })]}
      />,
    );
    expect(screen.queryByText("62 min")).not.toBeInTheDocument();
    expect(screen.queryByText("April 17, 2011")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/series/EpisodeList.test.tsx`
Expected: FAIL, cannot resolve `@/features/series/EpisodeList`.

- [ ] **Step 3: Implement `EpisodeCard.tsx`**

```tsx
import React from "react";
import Image from "next/image";
import Link from "next/link";
import { FaStar } from "react-icons/fa6";
import { paths } from "@/app/paths";
import { stillUrl } from "@/lib/tmdb/images";
import { formatDate } from "@/lib/utils";
import type { Episode } from "@/lib/types";

function EpisodeCard({
  seriesId,
  episode,
}: {
  seriesId: string | number;
  episode: Episode;
}) {
  const src = stillUrl(episode.stillPath, "w300");
  const airDate = formatDate(episode.airDate);

  return (
    <Link
      href={paths.episode(seriesId, episode.seasonNumber, episode.episodeNumber)}
      className="group flex flex-col gap-4 rounded-[14px] bg-[#27272a]/40 p-3 text-foreground transition hover:bg-[#27272a] sm:flex-row"
    >
      <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-[10px] bg-[#27272a] sm:w-[220px]">
        {src ? (
          <Image
            fill
            sizes="(min-width: 640px) 220px, 100vw"
            alt={episode.name}
            className="object-cover brightness-90 transition group-hover:brightness-100"
            src={src}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-3xl font-semibold text-white/30">
            {episode.episodeNumber}
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-baseline gap-3">
          <span className="text-lg font-semibold text-white/40">{episode.episodeNumber}</span>
          <h3 className="truncate text-lg font-medium text-white/90">{episode.name}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/60">
          {airDate && <span>{airDate}</span>}
          {/* Ternary, not `&&`: runtime is `number | null`, and `0 && jsx` renders a bare "0". */}
          {episode.runtime ? <span>{episode.runtime} min</span> : null}
          {episode.rating > 0 && (
            <span className="flex items-center gap-1">
              <FaStar className="text-yellow-500" size="14" />
              {episode.rating.toFixed(1)}
            </span>
          )}
        </div>

        {episode.overview && (
          <p className="line-clamp-3 text-sm leading-relaxed text-white/70">
            {episode.overview}
          </p>
        )}
      </div>
    </Link>
  );
}

export default EpisodeCard;
```

`react-icons` is already a dependency. Import `FaStar` from `react-icons/fa6` (NOT `react-icons/fa`, which is Font Awesome 5) and style it `className="text-yellow-500" size="14"`, matching the repo's only other star in `src/features/media/MediaCard.tsx:5,50`, so episode ratings look identical to every other rating in the app.

- [ ] **Step 4: Implement `EpisodeList.tsx`**

```tsx
import React from "react";
import Heading from "@/components/Heading";
import EpisodeCard from "@/features/series/EpisodeCard";
import type { Episode } from "@/lib/types";

function EpisodeList({
  seriesId,
  episodes,
}: {
  seriesId: string | number;
  episodes: Episode[];
}) {
  if (episodes.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Episodes</Heading>
      <ul className="flex flex-col gap-4">
        {episodes.map((episode) => (
          <li key={episode.id}>
            <EpisodeCard seriesId={seriesId} episode={episode} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default EpisodeList;
```

- [ ] **Step 5: Run tests, lint, tsc; commit**

Run: `npm test -- --run && npm run lint && npx tsc --noEmit`

```bash
git add src/features/series/EpisodeCard.tsx src/features/series/EpisodeList.tsx src/features/series/EpisodeList.test.tsx
git commit -m "feat(series): episode card and episode list"
```

---

### Task 5: `SeasonView` and the `/series/[id]/season/[n]` route

**Files:**
- Create: `src/features/series/SeasonView.tsx`, `src/app/series/[id]/season/[seasonNumber]/page.tsx`, `src/app/series/[id]/season/[seasonNumber]/loading.tsx`, `src/app/series/[id]/season/[seasonNumber]/error.tsx`

**Interfaces:**
- Consumes: `getTvShowDetails` (`@/lib/tmdb/series`), `getSeasonDetails` (`@/lib/tmdb/seasons`), `TmdbError` (`@/lib/tmdb/client`), `Breadcrumbs`, `EpisodeList`, `Container`, `ListSkeleton`, `posterUrl`, `formatDate`, `paths`.
- Produces: `<SeasonView seriesId={string} seasonNumber={string} />` (async server component).

Both the show and the season are **required** data (spec section 4): a TMDB 404 on either maps to `notFound()`, any other error propagates to `error.tsx`. They are fetched with `Promise.all` so the two round trips overlap.

- [ ] **Step 1: Implement `SeasonView.tsx`**

```tsx
import React from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import Breadcrumbs from "@/features/common/Breadcrumbs";
import EpisodeList from "@/features/series/EpisodeList";
import { paths } from "@/app/paths";
import { TmdbError } from "@/lib/tmdb/client";
import { posterUrl } from "@/lib/tmdb/images";
import { getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";
import { formatDate } from "@/lib/utils";

async function SeasonView({
  seriesId,
  seasonNumber,
}: {
  seriesId: string;
  seasonNumber: string;
}) {
  // Validate the raw string first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and render the wrong season.
  if (!/^\d+$/.test(seasonNumber)) notFound();
  const parsed = Number(seasonNumber);

  const [show, season] = await Promise.all([
    getTvShowDetails(seriesId),
    getSeasonDetails(seriesId, parsed),
  ]).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const src = posterUrl(season.posterPath, "w342");
  const airDate = formatDate(season.airDate);

  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <Breadcrumbs
        items={[
          { label: show.title, href: paths.seriesDetails(seriesId) },
          { label: season.name },
        ]}
      />

      <section className="flex flex-col gap-8 md:flex-row">
        <div className="relative aspect-[2/3] w-[200px] shrink-0 overflow-hidden rounded-[14px] bg-[#27272a] shadow-nextui-md md:w-[280px]">
          {src ? (
            <Image
              fill
              sizes="(min-width: 768px) 280px, 200px"
              alt={season.name}
              className="object-cover"
              src={src}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center px-4 text-center text-xl font-semibold text-white/50">
              {season.name}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">
            {season.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-white/60">
            <span>{show.title}</span>
            {airDate && <span>{airDate}</span>}
            <span>
              {season.episodeCount === 1 ? "1 episode" : `${season.episodeCount} episodes`}
            </span>
          </div>
          {season.overview && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-white/80 lg:text-base">
              {season.overview}
            </p>
          )}
        </div>
      </section>

      <EpisodeList seriesId={seriesId} episodes={season.episodes} />
    </Container>
  );
}

export default SeasonView;
```

The `pt-24 lg:pt-32` matches `PersonView.tsx`: the navbar is sticky and these pages have no billboard behind it, so the top padding is editorial spacing consistent with the person page. The title is a raw `<h1>` because `Heading` drops children for `as="h1"`.

- [ ] **Step 2: Route files**

`src/app/series/[id]/season/[seasonNumber]/page.tsx`:
```tsx
import SeasonView from "@/features/series/SeasonView";

export default async function SeasonPage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string }>;
}) {
  const { id, seasonNumber } = await params;
  return <SeasonView seriesId={id} seasonNumber={seasonNumber} />;
}
```

`src/app/series/[id]/season/[seasonNumber]/loading.tsx`:
```tsx
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <ListSkeleton itemsNumber={4} />
    </Container>
  );
}
```

`src/app/series/[id]/season/[seasonNumber]/error.tsx`:
```tsx
"use client";
import { useEffect } from "react";
import Container from "@/components/Container";

export default function SeasonError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container className="flex flex-col items-center gap-4 pt-32 text-center">
      <p className="text-xl text-white">Could not load this season right now.</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90"
      >
        Try again
      </button>
    </Container>
  );
}
```
This mirrors `src/app/people/[id]/error.tsx` exactly, including the `useEffect` console log and the `bg-accent` button, which resolves to the Netflix red through HeroUI's `--accent` token in `src/app/globals.css`.

- [ ] **Step 3: Build and smoke**

Run: `npm run lint && npx tsc --noEmit && npm test -- --run && npm run build`
Expected: the route table gains `/series/[id]/season/[seasonNumber]` (11 routes).
```bash
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
for p in /series/1399/season/1 /series/51025/season/1 /series/1399/season/99 /series/1399; do
  printf "%-34s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:3100$p)"
done
curl -s http://localhost:3100/series/1399/season/1 | grep -o "Winter Is Coming" | head -1
curl -s http://localhost:3100/series/51025 | grep -c ">Seasons<"
kill $(lsof -ti:3100)
```
Expected: `/series/1399/season/1` 200 and contains "Winter Is Coming"; `/series/51025/season/1` 200; `/series/1399/season/99` 404; the series detail page contains a "Seasons" heading.

- [ ] **Step 4: Commit**

```bash
git add src/features/series/SeasonView.tsx "src/app/series/[id]/season/[seasonNumber]/page.tsx" "src/app/series/[id]/season/[seasonNumber]/loading.tsx" "src/app/series/[id]/season/[seasonNumber]/error.tsx"
git commit -m "feat(series): /series/[id]/season/[n] page with episode list, loading and error states"
```

---

### Task 6: `EpisodeView` and the `/series/[id]/season/[n]/episode/[e]` route

**Files:**
- Create: `src/features/series/EpisodeView.tsx`, `src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/page.tsx`, `loading.tsx`, `error.tsx` in the same directory
- Modify: `src/features/people/CastRow.tsx`, `src/features/people/CastRow.test.tsx`

**Interfaces:**
- Consumes: `getEpisodeDetails`, `getSeasonDetails`, `getTvShowDetails`, `TmdbError`, `Breadcrumbs`, `CastRow`, `Container`, `stillUrl`, `formatDate`, `paths`.
- Produces: `<EpisodeView seriesId={string} seasonNumber={string} episodeNumber={string} />` (async server component); `CastRow` gains an optional `title` prop defaulting to `"Cast"`.

Guest stars reuse `CastRow`, which currently hard-codes the heading "Cast". Add an optional `title` prop rather than duplicating the component.

- [ ] **Step 1: Extend the `CastRow` test for the new prop**

Append this block to `src/features/people/CastRow.test.tsx`, inside the existing `describe("CastRow", ...)`. Leave every existing assertion untouched — the default must stay `"Cast"`:
```tsx
  it("uses a custom heading when a title is given", () => {
    render(<CastRow cast={[member({})]} title="Guest Stars" />);
    expect(screen.getByRole("heading", { name: "Guest Stars" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cast" })).not.toBeInTheDocument();
  });
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- --run src/features/people/CastRow.test.tsx`
Expected: FAIL — TypeScript/runtime rejects the unknown `title` prop, or the heading is still "Cast".

- [ ] **Step 3: Add the `title` prop to `CastRow.tsx`**

Change only the signature and the heading line:
```tsx
function CastRow({ cast, title = "Cast" }: { cast: CastMember[]; title?: string }) {
  if (cast.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{title}</Heading>
```
The rest of the file is unchanged. `Heading` types `children` as `string`, so `title` must stay a `string`.

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- --run src/features/people/CastRow.test.tsx`
Expected: PASS, including the pre-existing default-heading assertions.

- [ ] **Step 5: Implement `EpisodeView.tsx`**

```tsx
import React from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FaStar } from "react-icons/fa6";
import Container from "@/components/Container";
import Breadcrumbs from "@/features/common/Breadcrumbs";
import CastRow from "@/features/people/CastRow";
import { paths } from "@/app/paths";
import { TmdbError } from "@/lib/tmdb/client";
import { stillUrl } from "@/lib/tmdb/images";
import { getEpisodeDetails, getSeasonDetails } from "@/lib/tmdb/seasons";
import { getTvShowDetails } from "@/lib/tmdb/series";
import { formatDate } from "@/lib/utils";

async function EpisodeView({
  seriesId,
  seasonNumber,
  episodeNumber,
}: {
  seriesId: string;
  seasonNumber: string;
  episodeNumber: string;
}) {
  // Validate the raw strings first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and render the wrong episode.
  if (!/^\d+$/.test(seasonNumber) || !/^\d+$/.test(episodeNumber)) notFound();
  const season = Number(seasonNumber);
  const number = Number(episodeNumber);
  if (number < 1) notFound();

  const [show, seasonDetails, episode] = await Promise.all([
    getTvShowDetails(seriesId),
    getSeasonDetails(seriesId, season),
    getEpisodeDetails(seriesId, season, number),
  ]).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const src = stillUrl(episode.stillPath, "original");
  const airDate = formatDate(episode.airDate);
  const last = seasonDetails.episodes.length;
  const previous = number > 1 ? number - 1 : null;
  const next = number < last ? number + 1 : null;

  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <Breadcrumbs
        items={[
          { label: show.title, href: paths.seriesDetails(seriesId) },
          { label: seasonDetails.name, href: paths.season(seriesId, season) },
          { label: episode.name },
        ]}
      />

      <section className="flex flex-col gap-6">
        {src && (
          <div className="relative aspect-video w-full overflow-hidden rounded-[14px] bg-[#27272a] shadow-nextui-md">
            <Image fill sizes="100vw" priority alt={episode.name} className="object-cover" src={src} />
          </div>
        )}

        <div className="flex flex-col gap-4">
          <span className="text-sm text-white/50">
            {seasonDetails.name} &middot; Episode {episode.episodeNumber}
          </span>
          <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">
            {episode.name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-white/60">
            {airDate && <span>{airDate}</span>}
            {episode.runtime ? <span>{episode.runtime} min</span> : null}
            {episode.rating > 0 && (
              <span className="flex items-center gap-1">
                <FaStar className="text-yellow-500" size="14" />
                {episode.rating.toFixed(1)}
              </span>
            )}
          </div>

          {episode.overview && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-white/80 lg:text-base">
              {episode.overview}
            </p>
          )}
        </div>
      </section>

      <CastRow cast={episode.guestStars} title="Guest Stars" />

      <nav className="flex items-center justify-between gap-4 border-t border-white/10 pt-6">
        {previous ? (
          <Link
            href={paths.episode(seriesId, season, previous)}
            className="text-sm text-white/70 underline-offset-4 transition-colors hover:text-white hover:underline"
          >
            &larr; Episode {previous}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link
            href={paths.episode(seriesId, season, next)}
            className="text-sm text-white/70 underline-offset-4 transition-colors hover:text-white hover:underline"
          >
            Episode {next} &rarr;
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </Container>
  );
}

export default EpisodeView;
```

The empty `<span />` placeholders keep `justify-between` pinning the single remaining link to its correct edge on the first and last episode. `CastRow` returns `null` on an empty cast, so an episode with no guest stars renders no section at all.

- [ ] **Step 6: Route files**

`src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/page.tsx`:
```tsx
import EpisodeView from "@/features/series/EpisodeView";

export default async function EpisodePage({
  params,
}: {
  params: Promise<{ id: string; seasonNumber: string; episodeNumber: string }>;
}) {
  const { id, seasonNumber, episodeNumber } = await params;
  return (
    <EpisodeView seriesId={id} seasonNumber={seasonNumber} episodeNumber={episodeNumber} />
  );
}
```

`src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/loading.tsx`:
```tsx
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";

export default function Loading() {
  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <ListSkeleton itemsNumber={4} />
    </Container>
  );
}
```

`src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/error.tsx`:
```tsx
"use client";
import { useEffect } from "react";
import Container from "@/components/Container";

export default function EpisodeError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container className="flex flex-col items-center gap-4 pt-32 text-center">
      <p className="text-xl text-white">Could not load this episode right now.</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90"
      >
        Try again
      </button>
    </Container>
  );
}
```

- [ ] **Step 7: Build and smoke**

Run: `npm run lint && npx tsc --noEmit && npm test -- --run && npm run build`
Expected: the route table gains `/series/[id]/season/[seasonNumber]/episode/[episodeNumber]` (12 routes).
```bash
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
for p in /series/1399/season/1/episode/1 /series/1399/season/1/episode/10 /series/1399/season/1/episode/11; do
  printf "%-40s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:3100$p)"
done
curl -s http://localhost:3100/series/1399/season/1/episode/1 | grep -c ">Guest Stars<"
curl -s http://localhost:3100/series/1399/season/1/episode/1 | grep -o "Episode 2 " | head -1
curl -s http://localhost:3100/series/1399/season/1/episode/10 | grep -c "Episode 11"
kill $(lsof -ti:3100)
```
Expected: episodes 1 and 10 return 200, episode 11 returns 404; the first episode shows a "Guest Stars" heading and a forward link to Episode 2; episode 10 (the last) has no "Episode 11" link.

- [ ] **Step 8: Commit**

```bash
git add src/features/people/CastRow.tsx src/features/people/CastRow.test.tsx src/features/series/EpisodeView.tsx "src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/page.tsx" "src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/loading.tsx" "src/app/series/[id]/season/[seasonNumber]/episode/[episodeNumber]/error.tsx"
git commit -m "feat(series): episode page with guest stars and previous/next navigation"
```

---

### Task 7: Visual harness: season and episode pages, behavior checks, re-baseline the series detail page

**Files:**
- Modify: `scripts/visual/shoot.mjs`, `scripts/visual/behavior.mjs`, `scripts/visual/README.md`, `scripts/visual/baseline/*`

- [ ] **Step 1: Add the two pages to `shoot.mjs`**

`shoot.mjs` has no single page array: `STATIC_PAGES` is copied into `pagesToShoot` in `main()`, then the two detail pages are pushed by `resolveDetailPage`, then the people page is pushed as a literal. Find that literal, currently:
```js
    pagesToShoot.push({ slug: 'people-287', path: '/people/287' });
```
and add immediately after it:
```js
    pagesToShoot.push({ slug: 'series-1399-season-1', path: '/series/1399/season/1' });
    pagesToShoot.push({
      slug: 'series-1399-season-1-episode-1',
      path: '/series/1399/season/1/episode/1',
    });
```
The page-def shape is `{ slug, path }` and the three viewports (390, 768, 1440) come from the module-level `VIEWPORTS`, so nothing else changes. Page count goes 9 → 11, PNG count 27 → 33.

- [ ] **Step 2: Add two behavior checks to `behavior.mjs`**

`behavior.mjs` has **no checks array** — it is a sequence of top-level `await test(name, viewport, fn)` calls, where `name` begins with the check number, `viewport` is one of the module constants `D` (1440×900) or `M` (390×844), and `fn` is `async (page) => string`. A check fails by throwing, or if it produces any non-filtered console error. `base` is in scope. There are currently 10 checks, so the new ones are 11 and 12. Append them after check 10 and before the closing `await browser.close();` block:

```js
await test('11. season picker on a series page navigates client-side to the season page', D, async (page) => {
  await page.goto(base + '/series/51025', { waitUntil: 'networkidle' });
  const first = page.locator('a[href^="/series/51025/season/"]').first();
  const href = await first.getAttribute('href');
  await page.evaluate(() => { window.__marker = 'alive'; });
  await first.click();
  await page.waitForURL(`**${href}`);
  const marker = await page.evaluate(() => window.__marker);
  const h1 = await page.locator('h1').first().textContent();
  const episodes = await page.locator('a[href*="/episode/"]').count();
  if (marker !== 'alive') throw new Error(`full page load, marker=${marker}`);
  if (!h1?.trim()) throw new Error('season page has no h1');
  if (episodes < 1) throw new Error(`no episode links on ${href}`);
  return `-> ${href} h1="${h1.trim()}" episodes=${episodes} client-side`;
});

await test('12. episode page shows guest stars and walks next/previous', D, async (page) => {
  await page.goto(base + '/series/1399/season/1/episode/1', { waitUntil: 'networkidle' });
  const guests = await page.locator('a[href^="/people/"]').count();
  if (guests < 1) throw new Error('no guest star links on episode 1');
  if (await page.locator('a[href$="/episode/0"]').count() !== 0) {
    throw new Error('episode 1 must not link to a previous episode');
  }
  await page.locator('a[href$="/season/1/episode/2"]').first().click();
  await page.waitForURL('**/season/1/episode/2');
  const h1 = await page.locator('h1').first().textContent();
  await page.locator('a[href$="/season/1/episode/1"]').first().click();
  await page.waitForURL('**/season/1/episode/1');
  return `guests=${guests}; next -> "${h1?.trim()}"; previous -> back to episode 1`;
});
```
The breadcrumb on the episode page also links to `/series/1399/season/1`, so check 12 anchors its previous/next assertions on `href$=` suffixes rather than a bare `/episode/` prefix.

- [ ] **Step 3: Run the harness against the build**

```bash
npm run build
(PORT=3100 npm run start > /tmp/ww.log 2>&1 &); sleep 4
npm run visual:shoot -- scripts/visual/out/candidate http://localhost:3100
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
npm run visual:behavior -- http://localhost:3100
kill $(lsof -ti:3100)
cat scripts/visual/out/report/report.md
```
Expected: `series-51025-*` FAIL at all three viewports (the new Seasons section shifts everything below the billboard); `series-1399-season-1-*` and `series-1399-season-1-episode-1-*` reported as missing from the baseline; **`movies-969681-*` must PASS** — if it fails, `MovieDetailsView.tsx` was touched and must be reverted. Behavior: 12/12, plus spa-nav 5/5. If `home` or `*-popular` fail, inspect the diff PNG: content drift only → re-baseline per the README rule; layout change → stop and fix.

- [ ] **Step 4: Inspect and re-baseline**

Open `scripts/visual/out/report/series-51025-1440.diff.png` with the Read tool: the only new region must be the Seasons strip between the billboard and the Cast row, with everything below it shifted down unchanged. Also open `series-1399-season-1-1440.png` and `series-1399-season-1-episode-1-1440.png` from the candidate directory and confirm they render the season header, the episode list, the episode still and the guest star row — a new baseline is only worth freezing once it looks right. Then:
```bash
cp scripts/visual/out/candidate/series-51025-*.png \
   scripts/visual/out/candidate/series-1399-season-1-*.png \
   scripts/visual/out/candidate/series-1399-season-1-episode-1-*.png \
   scripts/visual/baseline/
node -e '
const fs=require("fs");
const b=JSON.parse(fs.readFileSync("scripts/visual/baseline/manifest.json"));
const c=JSON.parse(fs.readFileSync("scripts/visual/out/candidate/manifest.json"));
const take=new Set(["series-51025","series-1399-season-1","series-1399-season-1-episode-1"]);
b.pages=b.pages.filter(p=>!take.has(p.slug)).concat(c.pages.filter(p=>take.has(p.slug)));
fs.writeFileSync("scripts/visual/baseline/manifest.json",JSON.stringify(b,null,2));'
npm run visual:diff -- scripts/visual/baseline scripts/visual/out/candidate scripts/visual/out/report
```
Note the `cp` glob `series-1399-season-1-*.png` also matches the episode PNGs; listing them separately is harmless and keeps the intent explicit.
Expected: 33/33 PASS, Manifest differences: None.

- [ ] **Step 5: README and commit**

In `scripts/visual/README.md`: change the page count from 9 to 11 and the behavior count from 10 to 12, add `/series/1399/season/1` and `/series/1399/season/1/episode/1` to the page list, record `1399` alongside the existing fixed ids with a one-line note that Game of Thrones is used for season and episode pages because `51025` (Paradise Hotel) has 48-episode seasons and no guest stars, and add a dated re-baseline entry:
```
2026-09-11 — Seasons section: series-51025 re-baselined for the SeasonPicker added above the Cast row.
```
```bash
git add scripts/visual/shoot.mjs scripts/visual/behavior.mjs scripts/visual/README.md scripts/visual/baseline
git commit -m "test(visual): cover season and episode pages; re-baseline the series detail page for the season picker"
```

---

### Task 8: Docs

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Edit**

- Routes list: add `/series/[id]/season/[n]` and `/series/[id]/season/[n]/episode/[e]` to the `src/app/` line.
- `src/lib/tmdb/` line: add `seasons.ts` to the parenthesised file list.
- Layout: add one line under the existing component notes: "`Heading` only implements `as=\"h2\"`; `h1` and `h3`–`h6` render empty elements and drop their children, so page titles use a raw `<h1>` (see `PersonHero.tsx`, `SeasonView.tsx`)."
- Data flow: add one sentence: "Season and episode pages treat show, season and episode as required data, fetched together with `Promise.all`; `SeasonPicker` reads the season list already present on `TvShowDetails` and never lists season 0."
- Commands: no change.

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: season and episode routes, Heading caveat"
```

---

## Self-review

- **Spec coverage.** Section 2 row 3 asks for SeasonPicker ✔ T2, `/series/[id]/season/[n]` ✔ T5, `/series/[id]/season/[n]/episode/[e]` ✔ T6. Section 4 `/series/[id]/season/[n]`: Breadcrumbs ✔ T3/T5, season header with poster, name, air date and overview ✔ T5, EpisodeList ✔ T4, required details + season ✔ T5. Section 4 `/series/[id]/season/[n]/episode/[e]`: Breadcrumbs ✔ T6, EpisodeView with still, number, title, air date, runtime, overview and rating ✔ T6, guest stars as CastRow ✔ T6, previous/next episode links ✔ T6. Section 4 `/series/[id]` gains SeasonPicker ✔ T2. Section 3.2 `lib/types/series.ts` types `Season`, `SeasonDetails`, `Episode`, `EpisodeDetails` ✔ T1 (`Season` already existed). Section 7 tests: mappers against fixtures ✔ T1, components ✔ T2/T3/T4, harness extended and re-baselined ✔ T7. Section 8 risks: season 0 excluded from SeasonPicker and 404 → `notFound()` ✔ T2/T5/T6.
- **Deviations from the spec, deliberate.**
  1. Season and episode fetchers live in a new `src/lib/tmdb/seasons.ts` rather than in `series.ts` as spec 3.2 sketches. Same reasoning the People sub-project used for `credits.ts`: one focused module per coherent data unit, with its own fixtures and test file.
  2. `VideoGrid` on the episode page is deferred. Spec section 4 lists episode videos as the episode page's only *optional* data, and TMDB's `/tv/{id}/season/{n}/episode/{e}/videos` is a separate call; it is deferred to sub-project 4 (Detail enrichment), which owns video and provider sections, rather than being half-introduced here.
  3. `SeriesHero` from spec 3.2 is not built. The series detail page uses the shared `Billboard`, which already fills that role; renaming it is out of scope for this sub-project and would move the `series-51025` baseline for no user-visible gain.
- **Placeholders:** none. Every step carries the code or the exact command it needs.
- **Type consistency.** `Episode`, `SeasonDetails`, `EpisodeDetails` are defined in T1 (`src/lib/types/series.ts`) and consumed by `seasons.ts` (T1), `EpisodeCard`/`EpisodeList` (T4), `SeasonView` (T5) and `EpisodeView` (T6). `Season` is pre-existing and consumed by `SeasonPicker` (T2). `CastMember` flows from `mapCastMember` (`credits.ts`) through `mapEpisodeDetails` (T1) into `CastRow` (T6). `Crumb` is defined and exported by `Breadcrumbs` (T3) and used by T5 and T6. `GUEST_STAR_LIMIT` is exported by `seasons.ts` (T1) and asserted in its own test only. Getter names `getSeasonDetails` / `getEpisodeDetails` match `series.ts`'s existing `getTvShowDetails` convention and are spelled identically in T1, T5 and T6. `paths.season` / `paths.episode` are used with the signatures they already have.
- **Landmines carried from recon, restated so no task trips on them.** `Heading` silently drops `h1` children — use raw `<h1>` (T5, T6). `mapCast` takes `RawCredits`, not an array — guest stars go through `mapCastMember` (T1). The season endpoint has no `episode_count` — derive it (T1). `behavior.mjs` has no checks array — append `await test(...)` calls (T7). `npm test` defaults to watch mode — always `-- --run`. `MovieDetailsView.tsx` must not be touched, or `movies-969681` baselines move (T2, T7).
