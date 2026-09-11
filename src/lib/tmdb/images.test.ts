import { describe, expect, it, vi } from "vitest";
import { backdropUrl, logoUrl, posterUrl, profileUrl, stillUrl } from "@/lib/tmdb/images";

describe("images", () => {
  it("joins base, size and path", () => {
    expect(posterUrl("/abc.jpg")).toBe("https://image.tmdb.org/t/p/w500/abc.jpg");
    expect(posterUrl("/abc.jpg", "w342")).toBe("https://image.tmdb.org/t/p/w342/abc.jpg");
    expect(backdropUrl("/b.jpg")).toBe("https://image.tmdb.org/t/p/original/b.jpg");
    expect(profileUrl("/p.jpg")).toBe("https://image.tmdb.org/t/p/w185/p.jpg");
    expect(stillUrl("/s.jpg")).toBe("https://image.tmdb.org/t/p/w300/s.jpg");
    expect(logoUrl("/l.png")).toBe("https://image.tmdb.org/t/p/w92/l.png");
  });

  it("returns null for missing paths", () => {
    expect(posterUrl(null)).toBeNull();
    expect(backdropUrl(undefined)).toBeNull();
    expect(posterUrl("")).toBeNull();
  });

  it("falls back to the public TMDB image host when the env var is empty", () => {
    vi.stubEnv("TMBD_IMAGE_BASE_URL", "");
    expect(posterUrl("/x.jpg")).toBe("https://image.tmdb.org/t/p/w500/x.jpg");
    vi.unstubAllEnvs();
  });
});
