import { currentUserId } from "@/lib/auth/currentUserId";
import {
  ProxyRefusal,
  SECURITY_HEADERS,
  extraQuery,
  fetchPublic,
  isHlsManifest,
  parseTarget,
  responseHeaders,
  rewriteHls,
  upstreamHeaders,
} from "@/lib/tunerProxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Hobby plan ceiling (60 s); a live stream reconnects when the relay cuts it. Raise on Pro.
export const maxDuration = 60;

const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: SECURITY_HEADERS });
// A Response cannot carry a body with these.
const NO_BODY = [204, 205, 304];

/**
 * The stream relay for Tuner (/tuner/): fetches a playlist, manifest or segment for a signed-in visitor,
 * because most IPTV hosts are http-only or send no CORS headers. Off unless `TUNER_PROXY=1` (it carries
 * third-party video through this deployment). In order: relay on (503), same-origin (403), signed in
 * (401), an absolute http(s) `url` (400), the SSRF guard on every redirect hop (403), then the fetch
 * (502 on failure, never the upstream error text). The rules are in `src/lib/tunerProxy.ts`.
 */
export async function GET(request: Request): Promise<Response> {
  if (process.env.TUNER_PROXY !== "1") return refuse(503, "relayOff");
  // No header (an older browser, a media element in some engines) is allowed; a cross-site page is not.
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin" && site !== "none") return refuse(403, "forbidden");
  if (!(await currentUserId())) return refuse(401, "unauthenticated");

  const params = new URL(request.url).searchParams;
  const target = parseTarget(params.get("url"));
  if (!target) return refuse(400, "invalid");

  try {
    const { response, url } = await fetchPublic(target, {
      headers: upstreamHeaders(params, request.headers.get("range")),
      signal: request.signal, // the player went away: stop pulling a live stream
    });
    const headers = responseHeaders(response.headers);
    if (isHlsManifest(response.headers.get("content-type") ?? "", url)) {
      const text = await response.text();
      headers.delete("content-length");
      headers.delete("content-range");
      const body = text.includes("#EXT-X-") ? rewriteHls(text, url.href, extraQuery(params)) : text;
      return new Response(NO_BODY.includes(response.status) ? null : body, { status: response.status, headers });
    }
    return new Response(NO_BODY.includes(response.status) ? null : response.body, { status: response.status, headers });
  } catch (error) {
    if (error instanceof ProxyRefusal) return refuse(403, "blocked");
    // Name and code only: the message quotes the URL, and a playlist URL carries its credentials.
    const { name, code, cause } = (error ?? {}) as { name?: string; code?: string; cause?: { code?: string } };
    if (!request.signal.aborted) console.warn("/api/tuner/proxy failed", { name, code: code ?? cause?.code });
    return refuse(502, "upstream");
  }
}
