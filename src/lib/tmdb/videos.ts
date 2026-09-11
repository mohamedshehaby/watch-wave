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
