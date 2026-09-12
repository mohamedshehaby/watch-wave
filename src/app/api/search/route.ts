import { TmdbError } from "@/lib/tmdb/client";
import { searchMulti } from "@/lib/tmdb/search";

/** Longest query forwarded to TMDB. Anything past this is a paste accident or
 * an attempt to make the upstream URL enormous, so it is truncated, not rejected. */
export const MAX_QUERY_LENGTH = 100;

const CACHED = { "Cache-Control": "public, s-maxage=60" };
const UNCACHED = { "Cache-Control": "no-store" };

const EMPTY_PAGE = { items: [], page: 1, totalPages: 0, totalResults: 0 };

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1.
 * Sub-project D replaces this with `parsePage` from `@/lib/params`. */
function parsePage(raw: string | null): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

/**
 * The command palette's data source. Runs `searchMulti` server-side so the
 * TMDB key never reaches the browser, and always answers with JSON: a blank
 * query is an empty page, not an error, and an upstream failure is a status
 * code the palette can render as "Search is unavailable".
 *
 * Uses the web-standard `Response.json` rather than `next/server`'s
 * `NextResponse`: nothing here needs Next's extras (cookies, redirects,
 * rewrites), and the plain Response keeps this handler directly callable from
 * a Vitest jsdom test.
 */
export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH);
  const page = parsePage(searchParams.get("page"));

  if (!query) return Response.json(EMPTY_PAGE, { headers: CACHED });

  try {
    return Response.json(await searchMulti(query, page), { headers: CACHED });
  } catch (error: unknown) {
    if (error instanceof TmdbError) {
      console.warn(`/api/search upstream failure (status ${error.status})`, error);
      return Response.json({ error: "upstream" }, { status: 502, headers: UNCACHED });
    }
    console.error("/api/search failed", error);
    return Response.json({ error: "internal" }, { status: 500, headers: UNCACHED });
  }
}
