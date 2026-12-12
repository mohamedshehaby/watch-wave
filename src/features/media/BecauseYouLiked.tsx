import React from "react";
import MediaGrid from "@/features/media/MediaGrid";
import { currentUserId } from "@/lib/auth/currentUserId";
import { getRatingMap, getRatingSeeds } from "@/lib/actions/ratings";
import { getFavorites } from "@/lib/actions/favorites";
import { getWatchedKeys } from "@/lib/actions/watchStatus";
import { getMovieRecommendations, getTvRecommendations } from "@/lib/tmdb/recommendations";
import { buildRows, MAX_SEEDS, pickSeeds, SEED_MIN_RATING, type Seed } from "@/lib/becauseYouLiked";
import type { MediaType } from "@/lib/types";
import { getTranslations } from "next-intl/server";

// Prisma stores mediaType as a plain string; drop anything but movie/tv.
const isMedia = <T extends { mediaType: string }>(row: T): row is T & { mediaType: MediaType } =>
  row.mediaType === "movie" || row.mediaType === "tv";

/** Optional home-page section: any failure renders nothing (pattern: TrendingRow). */
async function loadRows() {
  try {
    if (!(await currentUserId())) return null;

    // Reads are bounded to what the picker needs: the newest MAX_SEEDS ratings >= 8 (full rows), the
    // key->value rating map (narrow select; feeds exclusion and the "rated below 8" favorite skip),
    // and only enough newest favorites to survive skipping every low-rated one.
    const [seedRows, ratingMap, watched] = await Promise.all([
      getRatingSeeds(MAX_SEEDS),
      getRatingMap(),
      getWatchedKeys(),
    ]);
    const lowRated = Object.entries(ratingMap)
      .filter(([, value]) => value < SEED_MIN_RATING)
      .map(([key, value]) => {
        const [mediaType, id] = key.split(":");
        return { mediaType, tmdbId: Number(id), title: "", value }; // title unused: never a seed
      });
    const favorites = await getFavorites(MAX_SEEDS + lowRated.length);
    const seeds = pickSeeds([...seedRows, ...lowRated].filter(isMedia), favorites.filter(isMedia));
    if (seeds.length === 0) return null;

    const settled = await Promise.allSettled(
      seeds.map((s: Seed) =>
        s.mediaType === "movie" ? getMovieRecommendations(s.tmdbId) : getTvRecommendations(s.tmdbId),
      ),
    );
    const candidates = settled.map((r, i) => {
      if (r.status === "fulfilled") return { seed: seeds[i], items: r.value.items };
      console.warn("recommendations unavailable for", seeds[i].title, r.reason);
      return { seed: seeds[i], items: [] };
    });

    const rows = buildRows(candidates, [...Object.keys(ratingMap), ...watched]);
    if (rows.length === 0) return null;

    return rows;
  } catch (e) {
    console.warn("because-you-liked rows unavailable for the home page", e);
    return null;
  }
}

async function BecauseYouLiked() {
  const rows = await loadRows();
  if (!rows) return null;
  const t = await getTranslations("media.home");
  return (
    <>
      {rows.map(({ seed, items }) => (
        <MediaGrid
          key={`${seed.mediaType}:${seed.tmdbId}`}
          title={seed.title}
          // The title can be in another script than the sentence around it.
          heading={t.rich("becauseYouLiked", { title: seed.title, bdi: (chunks) => <bdi>{chunks}</bdi> })}
          fetchItems={() => Promise.resolve({ items, page: 1, totalPages: 1, totalResults: items.length })}
        />
      ))}
    </>
  );
}

export default BecauseYouLiked;
