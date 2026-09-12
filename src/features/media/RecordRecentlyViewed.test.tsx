import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import RecordRecentlyViewed from "@/features/media/RecordRecentlyViewed";
import { readRecent } from "@/lib/recent";
import type { MediaSummary } from "@/lib/types";

const media = (over: Partial<MediaSummary> = {}): MediaSummary => ({
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/b.jpg", releaseDate: "2024-05-01", rating: 7.5, genres: ["Action"], ...over,
});

describe("RecordRecentlyViewed", () => {
  it("renders nothing", () => {
    window.localStorage.clear();
    const { container } = render(<RecordRecentlyViewed media={media()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("records the media on mount", () => {
    window.localStorage.clear();
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent().map((r) => r.id)).toEqual([7]);
  });

  it("does not re-record on a re-render with the same media", () => {
    window.localStorage.clear();
    const { rerender } = render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    const first = readRecent()[0].viewedAt;
    // A new object with identical identity fields must not restart the effect.
    rerender(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent()).toHaveLength(1);
    expect(readRecent()[0].viewedAt).toBe(first);
  });

  it("never throws when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => render(<RecordRecentlyViewed media={media()} />)).not.toThrow();
    vi.restoreAllMocks();
  });
});
