import { requestLocale } from "@/i18n/server";
import type { RawVideo } from "./types.raw";
import type { Video } from "@/lib/types";

export function mapVideo(raw: RawVideo): Video {
  return {
    id: raw.id,
    key: raw.key,
    name: raw.name,
    site: raw.site,
    type: raw.type,
    official: raw.official,
    publishedAt: raw.published_at,
  };
}

/**
 * TMDB treats `language` as a filter on `/videos`: `ar-SA` alone returns almost no trailers. A
 * non-English page therefore also asks for English and untagged videos; English is unchanged.
 */
export async function videoParams(): Promise<{ include_video_language?: string }> {
  const locale = await requestLocale();
  return locale === "en" ? {} : { include_video_language: `${locale},en,null` };
}
