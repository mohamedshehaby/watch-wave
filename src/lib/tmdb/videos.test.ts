import { describe, expect, it } from "vitest";
import { mapVideo } from "@/lib/tmdb/videos";

describe("mapVideo", () => {
  it("camelCases published_at and keeps the other fields", () => {
    expect(
      mapVideo({
        id: "v1",
        key: "abc",
        name: "Trailer",
        site: "YouTube",
        type: "Trailer",
        official: true,
        published_at: "2024-01-02T00:00:00.000Z",
      }),
    ).toEqual({
      id: "v1",
      key: "abc",
      name: "Trailer",
      site: "YouTube",
      type: "Trailer",
      official: true,
      publishedAt: "2024-01-02T00:00:00.000Z",
    });
  });
});
