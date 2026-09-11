import { afterEach, describe, expect, it, vi } from "vitest";
import { TmdbError, tmdbFetch } from "@/lib/tmdb/client";

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("tmdbFetch", () => {
  it("builds the URL from base, path, api_key, default language and params", async () => {
    const fetchMock = mockFetch(200, { ok: true });
    await tmdbFetch("/movie/popular", { page: 2 });
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.origin + url.pathname).toBe("https://api.themoviedb.org/3/movie/popular");
    expect(url.searchParams.get("api_key")).toBe("test-key");
    expect(url.searchParams.get("language")).toBe("en-US");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.search.startsWith("?&")).toBe(false);
  });

  it("omits undefined params", async () => {
    const fetchMock = mockFetch(200, {});
    await tmdbFetch("/tv/1", { page: undefined });
    expect(new URL(fetchMock.mock.calls[0][0] as string).searchParams.has("page")).toBe(false);
  });

  it("passes a 24h revalidate hint", async () => {
    const fetchMock = mockFetch(200, {});
    await tmdbFetch("/movie/1");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ next: { revalidate: 86400 } });
  });

  it("returns parsed JSON", async () => {
    mockFetch(200, { id: 7 });
    await expect(tmdbFetch<{ id: number }>("/movie/7")).resolves.toEqual({ id: 7 });
  });

  it("throws TmdbError with status on non-2xx", async () => {
    mockFetch(404, { status_message: "not found" });
    const err = (await tmdbFetch("/movie/0").catch((e) => e)) as TmdbError;
    expect(err).toBeInstanceOf(TmdbError);
    expect(err.status).toBe(404);
    expect(err.url).toContain("/movie/0");
    expect(err.url).not.toContain("test-key");
  });
});
