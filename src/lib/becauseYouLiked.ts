import type { MediaSummary, MediaType } from "@/lib/types";

export const SEED_MIN_RATING = 8;
export const MAX_SEEDS = 2;
export const ROW_SIZE = 4;

export type Seed = { mediaType: MediaType; tmdbId: number; title: string };
type RatedLike = Seed & { value: number }; // structural subset of Prisma Rating

const keyOf = (s: { mediaType: MediaType; tmdbId: number }) => `${s.mediaType}:${s.tmdbId}`;
const toSeed = (s: Seed): Seed => ({ mediaType: s.mediaType, tmdbId: s.tmdbId, title: s.title });

/** Both inputs arrive newest first; that order is kept. Favorites top up, they never replace. */
export function pickSeeds(ratings: RatedLike[], favorites: Seed[]): Seed[] {
  const picked: Seed[] = [];
  const seen = new Set<string>();
  for (const r of ratings) {
    if (picked.length >= MAX_SEEDS) break;
    if (r.value < SEED_MIN_RATING || seen.has(keyOf(r))) continue;
    seen.add(keyOf(r));
    picked.push(toSeed(r));
  }
  const lowRated = new Set(ratings.filter((r) => r.value < SEED_MIN_RATING).map(keyOf));
  for (const f of favorites) {
    if (picked.length >= MAX_SEEDS) break;
    if (seen.has(keyOf(f)) || lowRated.has(keyOf(f))) continue;
    seen.add(keyOf(f));
    picked.push(toSeed(f));
  }
  return picked;
}

/** Drops excluded, seed and already-shown titles; hides rows with fewer than ROW_SIZE survivors. */
export function buildRows(
  candidates: { seed: Seed; items: MediaSummary[] }[],
  excludeKeys: Iterable<string>,
): { seed: Seed; items: MediaSummary[] }[] {
  const blocked = new Set<string>(excludeKeys);
  for (const c of candidates) blocked.add(keyOf(c.seed));
  const rows: { seed: Seed; items: MediaSummary[] }[] = [];
  for (const c of candidates) {
    const survivors = c.items.filter((i) => !blocked.has(`${i.mediaType}:${i.id}`));
    if (survivors.length < ROW_SIZE) continue;
    const items = survivors.slice(0, ROW_SIZE);
    for (const i of items) blocked.add(`${i.mediaType}:${i.id}`);
    rows.push({ seed: c.seed, items });
  }
  return rows;
}
