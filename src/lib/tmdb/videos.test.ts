import { describe, expect, it } from "vitest";
import { mapVideo } from "@/lib/tmdb/videos";
import movieVideos from "./__fixtures__/movie-videos-969681.json";
import type { RawVideoList } from "./types.raw";

const rawVideos = movieVideos as RawVideoList;
const rawVideo = rawVideos.results[0];

describe("mapVideo", () => {
  it("camelCases published_at and keeps the other fields", () => {
    expect(mapVideo(rawVideo)).toEqual({
      id: rawVideo.id,
      key: rawVideo.key,
      name: rawVideo.name,
      site: rawVideo.site,
      type: rawVideo.type,
      official: rawVideo.official,
      publishedAt: rawVideo.published_at,
    });
  });
});
