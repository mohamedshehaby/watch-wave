import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, MAX_QUERY_LENGTH } from "@/app/api/search/route";
import { TmdbError } from "@/lib/tmdb/client";
import { searchMulti } from "@/lib/tmdb/search";
import type { Paginated, SearchHit } from "@/lib/types";

vi.mock("@/lib/tmdb/search", () => ({ searchMulti: vi.fn() }));

const mockSearch = vi.mocked(searchMulti);

const page = (items: SearchHit[] = []): Paginated<SearchHit> => ({
  items, page: 1, totalPages: 1, totalResults: items.length,
});

const movieHit: SearchHit = {
  kind: "movie", mediaType: "movie", id: 603, title: "The Matrix", overview: "",
  posterPath: "/m.jpg", backdropPath: null, releaseDate: "1999-03-30", rating: 8.2, genres: [],
};

const call = (url: string) => GET(new Request(`http://localhost:3000${url}`));

afterEach(() => vi.restoreAllMocks());

describe("GET /api/search", () => {
  it("returns the Paginated<SearchHit> page for a query, cached for 60s", async () => {
    mockSearch.mockResolvedValue(page([movieHit]));
    const response = await call("/api/search?q=matrix");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, s-maxage=60");
    expect(await response.json()).toEqual({
      items: [movieHit], page: 1, totalPages: 1, totalResults: 1,
    });
    expect(mockSearch).toHaveBeenCalledWith("matrix", 1, "en");
  });

  it("searches in the language the palette says it is in, and in English for anything else", async () => {
    mockSearch.mockResolvedValue(page());
    await call("/api/search?q=matrix&locale=ar");
    expect(mockSearch).toHaveBeenLastCalledWith("matrix", 1, "ar");
    await call("/api/search?q=matrix&locale=fr");
    expect(mockSearch).toHaveBeenLastCalledWith("matrix", 1, "en");
  });

  it("passes a clamped integer page through", async () => {
    mockSearch.mockResolvedValue(page());
    await call("/api/search?q=matrix&page=3");
    expect(mockSearch).toHaveBeenCalledWith("matrix", 3, "en");
    await call("/api/search?q=matrix&page=0");
    expect(mockSearch).toHaveBeenLastCalledWith("matrix", 1, "en");
    await call("/api/search?q=matrix&page=banana");
    expect(mockSearch).toHaveBeenLastCalledWith("matrix", 1, "en");
  });

  it("trims and truncates the query at MAX_QUERY_LENGTH", async () => {
    mockSearch.mockResolvedValue(page());
    expect(MAX_QUERY_LENGTH).toBe(100);
    const long = "a".repeat(150);
    await call(`/api/search?q=%20${long}%20`);
    expect(mockSearch).toHaveBeenCalledWith("a".repeat(100), 1, "en");
  });

  it("returns an empty page with HTTP 200 for a blank query without calling TMDB", async () => {
    for (const url of ["/api/search", "/api/search?q=", "/api/search?q=%20%20"]) {
      const response = await call(url);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        items: [], page: 1, totalPages: 0, totalResults: 0,
      });
    }
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it("maps a TmdbError to 502 upstream and does not cache it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockSearch.mockRejectedValue(new TmdbError(500, "https://api.themoviedb.org/3/search/multi"));
    const response = await call("/api/search?q=matrix");
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "upstream" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("maps any other failure to 500 internal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockSearch.mockRejectedValue(new Error("TMBD_BASE_URL is not set"));
    const response = await call("/api/search?q=matrix");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("never echoes the TMDB api key in an error body", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockSearch.mockRejectedValue(new TmdbError(401, "https://api.themoviedb.org/3/search/multi"));
    const body = await (await call("/api/search?q=matrix")).text();
    expect(body).not.toContain("api_key");
    expect(body).not.toContain(process.env.TMDB_API_KEY);
  });
});
