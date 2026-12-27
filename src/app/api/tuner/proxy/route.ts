import { currentAccount } from "@/lib/auth/currentUserId";
import { TUNER_LIMITS, allowTunerRequest, capStream, readUpTo, spendTunerBytes } from "@/lib/tunerLimits";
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

const refuse = (status: number, error: string, extra?: Record<string, string>) =>
  Response.json({ error }, { status, headers: { ...SECURITY_HEADERS, ...extra } });
const named = (error: unknown) => {
  const { name, code, cause } = (error ?? {}) as { name?: string; code?: string; cause?: { code?: string } };
  return { name, code: code ?? cause?.code };
};
// A Response cannot carry a body with these.
const NO_BODY = [204, 205, 304];

/**
 * The stream relay for Tuner (/tuner/): fetches a playlist, manifest or segment for a signed-in visitor,
 * because most IPTV hosts are http-only or send no CORS headers. Off unless `TUNER_PROXY=1` (it carries
 * third-party video through this deployment). In order: relay on (503), same-origin (403), signed in
 * (401), a verified email (403 `unverified`; the same row lookup, and nothing is charged before it),
 * the user's request and byte limits (429 `rateLimited` with Retry-After; a throttle that fails
 * refuses too), an absolute http(s) `url` (400), the SSRF guard on every redirect hop (403), then the
 * fetch, pinned to the addresses the guard checked (502 on failure, never the upstream error text). An
 * upstream that does not connect within `TUNER_LIMITS.connectMs`, or sends nothing for `idleMs`, is such a
 * failure on any redirect hop; once the headers are out, a stall cuts the stream instead. The body is
 * counted against the user's byte budget and cut past `TUNER_LIMITS.responseBytes`. The rules are in
 * `src/lib/tunerProxy.ts`, the limits in `src/lib/tunerLimits.ts`, the transport in `src/lib/tunerFetch.ts`.
 */
export async function GET(request: Request): Promise<Response> {
  if (process.env.TUNER_PROXY !== "1") return refuse(503, "relayOff");
  // No header (an older browser, a media element in some engines) is allowed; a cross-site page is not.
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin" && site !== "none") return refuse(403, "forbidden");
  const account = await currentAccount();
  if (!account) return refuse(401, "unauthenticated");
  // Sign-up is open, so an account alone proves nothing. Before any limit: this request charges none.
  if (!account.emailVerified) return refuse(403, "unverified");
  const userId = account.id;

  let wait: number;
  try {
    wait = await allowTunerRequest(userId);
  } catch (error) {
    // Fail closed: without a working throttle the relay does not relay.
    console.warn("/api/tuner/proxy throttle failed", named(error));
    wait = TUNER_LIMITS.blockSeconds;
  }
  if (wait > 0) return refuse(429, "rateLimited", { "Retry-After": String(wait) });

  const params = new URL(request.url).searchParams;
  const target = parseTarget(params.get("url"));
  if (!target) return refuse(400, "invalid");

  try {
    const { response, url } = await fetchPublic(target, {
      headers: upstreamHeaders(params, request.headers.get("range")),
      signal: request.signal, // the player went away: stop pulling a live stream
      connectMs: TUNER_LIMITS.connectMs,
      idleMs: TUNER_LIMITS.idleMs,
    });
    const headers = responseHeaders(response.headers);
    let body: ReadableStream<Uint8Array> | null = NO_BODY.includes(response.status) ? null : response.body;
    if (body && isHlsManifest(response.headers.get("content-type") ?? "", url)) {
      const read = await readUpTo(body, TUNER_LIMITS.manifestBytes);
      if ("text" in read) {
        headers.delete("content-length");
        headers.delete("content-range");
        const text = read.text.includes("#EXT-X-") ? rewriteHls(read.text, url.href, extraQuery(params)) : read.text;
        spendTunerBytes(userId, Buffer.byteLength(text));
        return new Response(text, { status: response.status, headers });
      }
      body = read.rest; // too large to be an HLS manifest: relayed as any other body
    }
    return new Response(body && capStream(body, userId), { status: response.status, headers });
  } catch (error) {
    if (error instanceof ProxyRefusal) return refuse(403, "blocked");
    // Name and code only: the message quotes the URL, and a playlist URL carries its credentials.
    if (!request.signal.aborted) console.warn("/api/tuner/proxy failed", named(error));
    return refuse(502, "upstream");
  }
}
