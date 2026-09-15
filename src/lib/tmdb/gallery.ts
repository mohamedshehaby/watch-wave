import { tmdbFetch } from "./client";
import type { RawEpisodeImageList, RawImage, RawImageList } from "./types.raw";
import type { ImageInfo, MediaImages } from "@/lib/types";

/**
 * Per-list cap (spec §3.2). TMDB returns several hundred posters for a popular
 * title; twelve keeps the gallery one scrollable row and the RSC payload small.
 */
export const GALLERY_LIMIT = 12;

export function mapImage(raw: RawImage): ImageInfo {
  return {
    path: raw.file_path,
    width: raw.width,
    height: raw.height,
    aspectRatio: raw.aspect_ratio,
  };
}

/**
 * Most-voted first, then capped. TMDB's own order mixes upload time and votes and
 * puts low-quality fan art first as often as not. Sorts a copy, never the caller's
 * array; Array.prototype.sort is stable, so equal vote counts keep TMDB's order.
 */
export function topImages(raws: RawImage[], limit: number = GALLERY_LIMIT): ImageInfo[] {
  return [...raws]
    .sort((a, b) => b.vote_count - a.vote_count)
    .slice(0, limit)
    .map(mapImage);
}

export function mapMediaImages(raw: RawImageList): MediaImages {
  return { backdrops: topImages(raw.backdrops), posters: topImages(raw.posters) };
}

/**
 * TMDB's `/images` endpoints treat `client.ts`'s default `language=en-US` as a hard
 * content filter, not a preference — it drops every image that isn't tagged `en` or
 * untagged, gutting the gallery for non-English titles. Adding this alongside it
 * widens the filter back out to English-tagged plus untagged images, without
 * touching the shared default itself.
 */
const IMAGE_LANGUAGE_PARAMS = { include_image_language: "en,null" };

export async function getMovieImages(id: string | number): Promise<MediaImages> {
  return mapMediaImages(
    await tmdbFetch<RawImageList>(`/movie/${id}/images`, IMAGE_LANGUAGE_PARAMS),
  );
}

export async function getTvImages(id: string | number): Promise<MediaImages> {
  return mapMediaImages(await tmdbFetch<RawImageList>(`/tv/${id}/images`, IMAGE_LANGUAGE_PARAMS));
}

/** Episodes have a single `stills` list, so this returns a flat ImageInfo[] rather than MediaImages. */
export async function getEpisodeImages(
  seriesId: string | number,
  seasonNumber: number,
  episodeNumber: number,
): Promise<ImageInfo[]> {
  const raw = await tmdbFetch<RawEpisodeImageList>(
    `/tv/${seriesId}/season/${seasonNumber}/episode/${episodeNumber}/images`,
    IMAGE_LANGUAGE_PARAMS,
  );
  return topImages(raw.stills);
}
