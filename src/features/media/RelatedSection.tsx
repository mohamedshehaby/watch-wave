import React from "react";
import RelatedTabs from "@/features/media/RelatedTabs";
import { getSimilarMovies } from "@/lib/tmdb/movies";
import { getMovieRecommendations, getTvRecommendations } from "@/lib/tmdb/recommendations";
import { getSimilarTvShows } from "@/lib/tmdb/series";
import type { MediaSummary, MediaType, Paginated } from "@/lib/types";

/** Both lists are optional sections (spec §4): one failing must not take the
 * other — or the page — down, which is why this is allSettled rather than all. */
function itemsOf(
  result: PromiseSettledResult<Paginated<MediaSummary>>,
  label: string,
  id: string,
): MediaSummary[] {
  if (result.status === "fulfilled") return result.value.items;
  console.warn(`${label} unavailable for ${id}`, result.reason);
  return [];
}

async function RelatedSection({ mediaType, id }: { mediaType: MediaType; id: string }) {
  const [similar, recommended] =
    mediaType === "movie"
      ? await Promise.allSettled([getSimilarMovies(id), getMovieRecommendations(id)])
      : await Promise.allSettled([getSimilarTvShows(id), getTvRecommendations(id)]);

  return (
    <RelatedTabs
      mediaType={mediaType}
      similar={itemsOf(similar, "similar titles", id)}
      recommended={itemsOf(recommended, "recommendations", id)}
    />
  );
}

export default RelatedSection;
