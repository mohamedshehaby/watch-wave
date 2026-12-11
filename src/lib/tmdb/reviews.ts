import { tmdbFetch } from "./client";
import type { RawReview, RawReviewList } from "./types.raw";
import type { Review } from "@/lib/types";

/** TMDB occasionally glues an absolute avatar URL onto its own path prefix, e.g. "/https://secure.gravatar.com/...". Strip the leading slash in that case only. */
function mapAvatarPath(raw: string | null): string | null {
  if (!raw) return null;
  return raw.startsWith("/http") ? raw.slice(1) : raw;
}

export function mapReview(raw: RawReview): Review {
  return {
    id: raw.id,
    author: raw.author,
    avatarPath: mapAvatarPath(raw.author_details.avatar_path),
    rating: raw.author_details.rating ?? null,
    // Store the date-only prefix so the domain field can go straight through
    // the existing formatDate(), which rejects a full ISO timestamp.
    createdAt: raw.created_at ? raw.created_at.slice(0, 10) : "",
    content: raw.content,
    url: raw.url,
  };
}

// TMDB treats `language` as a filter on `/reviews` and nearly every review is English, so reviews
// are read in English on every page (they are user text, rendered with `dir="auto"`).
const REVIEW_PARAMS = { page: 1, language: "en-US" };

export async function getMovieReviews(id: string | number): Promise<Review[]> {
  const raw = await tmdbFetch<RawReviewList>(`/movie/${id}/reviews`, REVIEW_PARAMS);
  return raw.results.map(mapReview);
}

export async function getTvShowReviews(id: string | number): Promise<Review[]> {
  const raw = await tmdbFetch<RawReviewList>(`/tv/${id}/reviews`, REVIEW_PARAMS);
  return raw.results.map(mapReview);
}
