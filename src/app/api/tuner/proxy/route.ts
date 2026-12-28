import { currentAccount } from "@/lib/auth/currentUserId";
import { TUNER_LIMITS, allowTunerRequest, capStream, readUpTo, spendTunerBytes, takeTunerSlot } from "@/lib/tunerLimits";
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
 * third-party video through this deployment). In order:
 * 1. relay on (503 `relayOff`);
 * 2. same-origin (403 `forbidden`);
 * 3. signed in (401 `unauthenticated`);
 * 4. a verified email (403 `unverified`; the same row lookup, and nothing is charged before it);
 * 5. one of the user's `TUNER_LIMITS.inFlight` slots on this instance (429 `rateLimited`, `Retry-After: 1`,
 *    nothing charged), held until the response has ended. A request for an image (`Sec-Fetch-Dest: image`:
 *    Tuner's tints of channel logos, a screenful at a time) gets one only while fewer than
 *    `inFlightImages` are taken, so it can never be what keeps a segment or a playlist out;
 * 6. the user's request and byte limits and the whole site's request ceiling (429 `rateLimited` with
 *    Retry-After; a throttle that fails refuses too);
 * 7. an absolute http(s) `url` (400 `invalid`);
 * 8. the SSRF guard on every redirect hop (403 `blocked`);
 * 9. the fetch, pinned to the addresses the guard checked (502 `upstream` on failure, never the upstream
 *    error text). An upstream that does not connect within `TUNER_LIMITS.connectMs`, or sends nothing for
 *    `idleMs`, is such a failure on any redirect hop; once the headers are out, a stall cuts the stream.
 *    So is an HLS manifest whose rewrite would come to more than `TUNER_LIMITS.rewrittenBytes`.
 * The body is counted against the user's byte budget and cut past `TUNER_LIMITS.responseBytes`.
 *
 * The slot is given back on every way out: by the `finally` for an answer whose body is not the upstream's
 * (every refusal, a rewritten manifest, a bodiless status), by `capStream` when a relayed body is over
 * (read to its end, failed, cut, or cancelled, which is what Next does to a body it is sending when the
 * player goes away), and by the request's abort signal once a body has been returned, because a body whose
 * player had left before this handler returned is dropped by Next unread and uncancelled. A player that
 * leaves while the handler is still working does not free the slot early: the fetch stops with the signal,
 * but the name lookup in the guard cannot be stopped, and the cap is what bounds how many of those one
 * user has running.
 *
 * The rules are in `src/lib/tunerProxy.ts`, the limits in `src/lib/tunerLimits.ts`, the transport in
 * `src/lib/tunerFetch.ts`.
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

  // The browser names what a request is for, and a page cannot change it. No header: not an image.
  const image = request.headers.get("sec-fetch-dest") === "image";
  const release = takeTunerSlot(userId, image ? TUNER_LIMITS.inFlightImages : TUNER_LIMITS.inFlight);
  // A slot comes back when a segment or a playlist finishes, which is within a second or two.
  if (!release) return refuse(429, "rateLimited", { "Retry-After": "1" });
  let relaying = false;
  // Only for a body already returned; until then the slot is this handler's, and its `finally` gives it back.
  request.signal.addEventListener("abort", () => void (relaying && release()), { once: true });
  try {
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
        // Throws past the limit, which is the 502 below: the answer is never built, sent or charged.
        const text = read.text.includes("#EXT-X-") ? rewriteHls(read.text, url.href, TUNER_LIMITS.rewrittenBytes, extraQuery(params)) : read.text;
        spendTunerBytes(userId, Buffer.byteLength(text));
        // ponytail: this answer stays in memory until the client has taken it, while its slot goes back as
        // soon as this handler returns (the `finally`). A client that reads slowly can so leave up to its
        // byte budget of them waiting here: 128 at `rewrittenBytes` each. The upgrade is to send it in
        // chunks through `capStream`, as a relayed body is (a single chunk would be pulled whole at once):
        // it would keep its slot until the client has taken it, and the most would be `inFlight` of them.
        return new Response(text, { status: response.status, headers });
      }
      body = read.rest; // too large to be an HLS manifest: relayed as any other body
    }
    if (!body) return new Response(null, { status: response.status, headers });
    const relayed = new Response(capStream(body, userId, TUNER_LIMITS.responseBytes, release), { status: response.status, headers });
    relaying = true; // from here the slot is the body's to give back
    if (request.signal.aborted) release(); // the player left meanwhile: Next will drop this body unread
    return relayed;
  } catch (error) {
    if (error instanceof ProxyRefusal) return refuse(403, "blocked");
    // Name and code only: the message quotes the URL, and a playlist URL carries its credentials.
    if (!request.signal.aborted) console.warn("/api/tuner/proxy failed", named(error));
    return refuse(502, "upstream");
  } finally {
    if (!relaying) release();
  }
}

/**
 * The relay answers GET only. Without this, Next answers a HEAD by running GET and dropping its body unread
 * and uncancelled, with no abort either: a real GET to the upstream, and a slot that comes back only when
 * the idle timer ends the unread body, or never when the body was short enough to arrive whole (a body
 * nobody reads does not report its end). Tuner's players never send one.
 */
export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { ...SECURITY_HEADERS, Allow: "GET" } });
}
