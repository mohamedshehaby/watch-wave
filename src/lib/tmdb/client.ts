import { tmdbLanguage } from "@/i18n/format";
import { requestLocale } from "@/i18n/server";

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

function buildUrl(path: string, language: string, params: Params = {}) {
  const url = new URL(`${baseUrl()}${path.startsWith("/") ? path : `/${path}`}`);
  url.searchParams.set("api_key", apiKey());
  url.searchParams.set("language", language);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url;
}

/**
 * `language` follows the page being rendered (`en-US`, or `ar-SA` under `/ar`); a server action or
 * route handler has no page and gets English unless it passes `params.language` itself. The
 * language is part of the URL, so each locale has its own entry in the 24h data cache.
 */
export async function tmdbFetch<T>(path: string, params: Params = {}): Promise<T> {
  const url = buildUrl(path, tmdbLanguage(await requestLocale()), params);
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

/**
 * `tmdbFetch` for the one thing a page is about (a movie, a series, a person). TMDB answers an
 * untranslated title with an empty overview or biography; when the first of `fields` is blank on a
 * non-English page, one English request fills every blank field listed. At most one extra request
 * per page view, never for lists or cards. A failed fallback keeps the blank text.
 */
export async function tmdbFetchFilled<T extends object>(path: string, fields: (keyof T)[]): Promise<T> {
  const data = await tmdbFetch<T>(path);
  const isBlank = (field: keyof T) => !String(data[field] ?? "").trim();
  if (!isBlank(fields[0]) || (await requestLocale()) === "en") return data;
  const english = await tmdbFetch<T>(path, { language: "en-US" }).catch(() => null);
  if (english) for (const field of fields.filter(isBlank)) data[field] = english[field];
  return data;
}
