export const TMDB_REVALIDATE_SECONDS = 24 * 60 * 60;

export class TmdbError extends Error {
  status: number;
  url: string;
  constructor(status: number, url: string) {
    super(`TMDB request failed with ${status}: ${url}`);
    this.name = "TmdbError";
    this.status = status;
    this.url = url;
  }
}

type Params = Record<string, string | number | undefined>;

function baseUrl() {
  const base = process.env.TMBD_BASE_URL;
  if (!base) throw new Error("TMBD_BASE_URL is not set");
  return base.replace(/\/$/, "");
}

function apiKey() {
  const key = process.env.TMDB_API_KEY;
  if (!key) throw new Error("TMDB_API_KEY is not set");
  return key;
}

export function buildUrl(path: string, params: Params = {}) {
  const url = new URL(`${baseUrl()}${path.startsWith("/") ? path : `/${path}`}`);
  url.searchParams.set("api_key", apiKey());
  url.searchParams.set("language", "en-US");
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url;
}

export async function tmdbFetch<T>(path: string, params: Params = {}): Promise<T> {
  const url = buildUrl(path, params);
  const response = await fetch(url.toString(), {
    method: "GET",
    headers: { "Content-Type": "application/json" },
    next: { revalidate: TMDB_REVALIDATE_SECONDS },
  });
  if (!response.ok) {
    url.searchParams.delete("api_key");
    throw new TmdbError(response.status, url.toString());
  }
  return (await response.json()) as T;
}
