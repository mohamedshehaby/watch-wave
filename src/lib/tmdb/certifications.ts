import { tmdbFetch } from "./client";
import type { RawContentRatings, RawReleaseDates } from "./types.raw";
import type { Certification } from "@/lib/types";

/** The only region this app surfaces, matching providers.ts's PROVIDER_REGION. */
export const CERTIFICATION_REGION = "US";

/** TMDB release type 3 is the theatrical release — the rating audiences recognise. */
const THEATRICAL_RELEASE_TYPE = 3;

export function mapMovieCertification(raw: RawReleaseDates): Certification {
  const region = raw.results.find((r) => r.iso_3166_1 === CERTIFICATION_REGION);
  const rated = (region?.release_dates ?? []).filter((entry) => entry.certification.trim() !== "");
  if (rated.length === 0) return { rating: null, releaseDate: null };

  const chosen = rated.find((entry) => entry.type === THEATRICAL_RELEASE_TYPE) ?? rated[0];
  return {
    rating: chosen.certification.trim(),
    // TMDB sends a full ISO timestamp; keep the date part only so formatDate can read it.
    releaseDate: chosen.release_date.slice(0, 10),
  };
}

export function mapTvContentRating(raw: RawContentRatings): Certification {
  const rating = raw.results.find((r) => r.iso_3166_1 === CERTIFICATION_REGION)?.rating.trim();
  return { rating: rating ? rating : null, releaseDate: null };
}

export async function getMovieCertification(id: string | number): Promise<Certification> {
  return mapMovieCertification(await tmdbFetch<RawReleaseDates>(`/movie/${id}/release_dates`));
}

export async function getTvContentRating(id: string | number): Promise<Certification> {
  return mapTvContentRating(await tmdbFetch<RawContentRatings>(`/tv/${id}/content_ratings`));
}
