import { afterEach, describe, expect, it, vi } from "vitest";
import movieImagesFixture from "./__fixtures__/movie-images-969681.json";
import tvImagesFixture from "./__fixtures__/tv-images-51025.json";
import episodeImagesFixture from "./__fixtures__/tv-episode-images-1399-1-1.json";
import {
  GALLERY_LIMIT, getEpisodeImages, getMovieImages, getTvImages, mapImage, mapMediaImages, topImages,
} from "@/lib/tmdb/gallery";
import type { RawEpisodeImageList, RawImage, RawImageList } from "@/lib/tmdb/types.raw";

const rawMovieImages = movieImagesFixture as RawImageList;
const rawTvImages = tvImagesFixture as RawImageList;
const rawEpisodeImages = episodeImagesFixture as RawEpisodeImageList;

afterEach(() => vi.unstubAllGlobals());

function image(over: Partial<RawImage> = {}): RawImage {
  return {
    file_path: "/a.jpg", width: 1920, height: 1080, aspect_ratio: 1.778,
    vote_average: 5, vote_count: 1, ...over,
  };
}

function stubJson(body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapImage", () => {
  it("renames TMDB's snake_case fields and drops the vote fields the UI never shows", () => {
    expect(mapImage(image({ file_path: "/x.jpg", width: 3840, height: 2160, aspect_ratio: 1.778 }))).toEqual({
      path: "/x.jpg", width: 3840, height: 2160, aspectRatio: 1.778,
    });
  });
});

describe("topImages", () => {
  it("sorts by vote_count descending", () => {
    const result = topImages([
      image({ file_path: "/low.jpg", vote_count: 1 }),
      image({ file_path: "/high.jpg", vote_count: 40 }),
      image({ file_path: "/mid.jpg", vote_count: 12 }),
    ]);
    expect(result.map((i) => i.path)).toEqual(["/high.jpg", "/mid.jpg", "/low.jpg"]);
  });

  it("caps at GALLERY_LIMIT and does not mutate its input", () => {
    expect(GALLERY_LIMIT).toBe(12);
    const input = Array.from({ length: 30 }, (_, i) => image({ file_path: `/${i}.jpg`, vote_count: i }));
    const snapshot = input.map((i) => i.file_path);
    const result = topImages(input);
    expect(result).toHaveLength(GALLERY_LIMIT);
    expect(result[0].path).toBe("/29.jpg");
    expect(input.map((i) => i.file_path)).toEqual(snapshot);
  });

  it("honours an explicit smaller limit and copes with an empty list", () => {
    expect(topImages([image(), image()], 1)).toHaveLength(1);
    expect(topImages([])).toEqual([]);
  });
});

describe("mapMediaImages", () => {
  it("caps and sorts both lists of the recorded movie fixture", () => {
    const images = mapMediaImages(rawMovieImages);
    expect(images.backdrops.length).toBeLessThanOrEqual(GALLERY_LIMIT);
    expect(images.posters.length).toBeLessThanOrEqual(GALLERY_LIMIT);
    expect(images.backdrops.length).toBeGreaterThan(0);
    expect(images.backdrops[0].path).toBe(
      [...rawMovieImages.backdrops].sort((a, b) => b.vote_count - a.vote_count)[0].file_path,
    );
  });

  it("maps a series fixture with fewer images than the cap", () => {
    const images = mapMediaImages(rawTvImages);
    expect(images.backdrops).toHaveLength(Math.min(rawTvImages.backdrops.length, GALLERY_LIMIT));
  });
});

// TMDB's /images endpoints filter by `language` rather than merely preferring it, so
// every getter below must widen the filter with `include_image_language=en,null`
// (URLSearchParams encodes the comma as %2C) alongside client.ts's default language.
const INCLUDE_IMAGE_LANGUAGE_PARAM = "include_image_language=en%2Cnull";

describe("the getters", () => {
  it("fetch /movie/{id}/images", async () => {
    const fetchMock = stubJson(rawMovieImages);
    const images = await getMovieImages(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/images");
    expect(String(fetchMock.mock.calls[0][0])).toContain(INCLUDE_IMAGE_LANGUAGE_PARAM);
    expect(images.backdrops.length).toBeGreaterThan(0);
  });

  it("fetch /tv/{id}/images", async () => {
    const fetchMock = stubJson(rawTvImages);
    await getTvImages(51025);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/images");
    expect(String(fetchMock.mock.calls[0][0])).toContain(INCLUDE_IMAGE_LANGUAGE_PARAM);
  });

  it("fetch an episode's stills and return them as a flat, capped list", async () => {
    const fetchMock = stubJson(rawEpisodeImages);
    const stills = await getEpisodeImages(1399, 1, 1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/1399/season/1/episode/1/images");
    expect(String(fetchMock.mock.calls[0][0])).toContain(INCLUDE_IMAGE_LANGUAGE_PARAM);
    expect(stills.length).toBe(Math.min(rawEpisodeImages.stills.length, GALLERY_LIMIT));
    expect(stills[0].path).toBe(
      [...rawEpisodeImages.stills].sort((a, b) => b.vote_count - a.vote_count)[0].file_path,
    );
  });
});
