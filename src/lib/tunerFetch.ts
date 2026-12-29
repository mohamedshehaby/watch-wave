import http from "node:http";
import https from "node:https";
import { isIPv4, type LookupFunction } from "node:net";
import { Readable, pipeline } from "node:stream";
import { constants, createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

/**
 * The relay's transport: one GET whose connection can only go to `addresses`, the ones the SSRF guard
 * just checked. `fetch` resolves the name a second time when it connects, which is the DNS-rebinding
 * window; `node:http` takes a `lookup`, so the name is never resolved again. Redirects are not followed
 * (`fetchPublic` does that by hand, guarding every hop). TLS still verifies the certificate against the
 * URL's hostname. An IP-literal URL never calls `lookup`; the guard checked the literal itself.
 *
 * The host is one a visitor named, so the request does not wait on it for long. Two timeouts, both on this
 * one request and so on every redirect hop (each hop is its own call), both ending in a destroyed socket:
 * - `connectMs` for the connection to be up: TCP, and for https the TLS handshake, however it trickles;
 * - `idleMs` of silence on the socket after that, before the headers or in the middle of the body. It is
 *   the socket's own timer, so it also fires when nobody reads the body (the player paused, or the
 *   response was dropped): an abandoned response cannot keep its upstream connection.
 * Before the headers either one rejects (the relay answers 502); after them the body errors (a cut stream).
 *
 * The promise always settles. Node can close a request without a response and without an error: it does
 * so to a `101 Switching Protocols` that carries Upgrade headers, because nobody here listens for the
 * upgrade, and with the socket gone neither timeout would ever fire. So a request that closes unanswered
 * rejects too (502), whatever closed it.
 */
export type PinnedInit = { headers: Record<string, string>; signal?: AbortSignal; connectMs: number; idleMs: number };
export type PinnedFetch = (url: URL, init: PinnedInit, addresses: string[]) => Promise<Response>;

// Lenient at the end of input, as fetch() is: an empty or cut compressed body ends the stream instead of
// erroring it (zlib's default answers `Z_BUF_ERROR` to `Content-Encoding: gzip` with no bytes).
const ZLIB = { flush: constants.Z_SYNC_FLUSH, finishFlush: constants.Z_SYNC_FLUSH };
const BROTLI = { flush: constants.BROTLI_OPERATION_FLUSH, finishFlush: constants.BROTLI_OPERATION_FLUSH };
const DECODERS: Record<string, () => NodeJS.ReadWriteStream> = {
  gzip: () => createGunzip(ZLIB),
  "x-gzip": () => createGunzip(ZLIB),
  deflate: () => createInflate(ZLIB),
  br: () => createBrotliDecompress(BROTLI),
};
// The upstream chooses how many decoders are allocated; fetch() stops at 5 too.
const MAX_ENCODINGS = 5;

/**
 * The decoders for a `content-encoding` value, in the order to apply them (the header lists the codings
 * in the order they were applied, so the last one comes off first). Throws for a coding with no decoder:
 * the bytes could only be relayed still encoded, under a header that says otherwise.
 */
function decodersFor(header: string | undefined): NodeJS.ReadWriteStream[] {
  const codings = (header ?? "").toLowerCase().split(",").map((coding) => coding.trim()).filter((coding) => coding && coding !== "identity");
  if (codings.length > MAX_ENCODINGS || codings.some((coding) => !Object.hasOwn(DECODERS, coding))) throw new Error("unsupported content-encoding");
  return codings.reverse().map((coding) => DECODERS[coding]());
}
// A Response cannot carry a body with these.
const NO_BODY = [204, 205, 304];
// What a timed-out request fails with: a name and a code for the log, and no URL in the message.
const timedOut = (code: "TUNER_CONNECT_TIMEOUT" | "TUNER_IDLE_TIMEOUT") => Object.assign(new Error("upstream timed out"), { name: "TimeoutError", code });
const unanswered = () => Object.assign(new Error("upstream closed without a response"), { code: "TUNER_NO_RESPONSE" });

export const pinnedFetch: PinnedFetch = (url, init, addresses) =>
  new Promise((resolve, reject) => {
    const pinned = addresses.map((address) => ({ address, family: isIPv4(address) ? 4 : 6 }));
    // net asks for all of them (it tries the families in turn, as fetch did) or for one.
    const lookup = ((_hostname, options, callback) => {
      if (pinned.length === 0) callback(new Error("no pinned address"), "", 0);
      else if (options.all) callback(null, pinned);
      else callback(null, pinned[0].address, pinned[0].family);
    }) as LookupFunction;
    // ponytail: one connection per request (`agent: false`), so every segment pays a TCP and TLS handshake.
    // If that latency matters, a keep-alive Agent used only by this function is safe (its sockets were all
    // opened through a pinned lookup), but a frozen serverless instance wakes up holding dead sockets.
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      { agent: false, headers: { "accept-encoding": "gzip, deflate, br", ...init.headers }, signal: init.signal, lookup, timeout: init.idleMs },
      (res) => {
        try {
          const headers = new Headers();
          for (const [name, value] of Object.entries(res.headers)) if (typeof value === "string") headers.set(name, value);
          const status = res.statusCode ?? 0;
          if (NO_BODY.includes(status)) {
            res.destroy();
            return resolve(new Response(null, { status, headers }));
          }
          // The caller sees decoded bytes and a `content-encoding` header, exactly as from fetch().
          const decoders = decodersFor(res.headers["content-encoding"]);
          const body = decoders.length ? pipeline([res, ...decoders], () => {}) : res;
          resolve(new Response(Readable.toWeb(body as Readable) as ReadableStream<Uint8Array>, { status, headers }));
        } catch (error) {
          res.destroy();
          reject(error);
        }
      },
    );
    // Node only reports an idle socket; ending the request is up to the caller.
    request.on("timeout", () => request.destroy(timedOut("TUNER_IDLE_TIMEOUT")));
    const connecting = setTimeout(() => request.destroy(timedOut("TUNER_CONNECT_TIMEOUT")), init.connectMs);
    request.on("socket", (socket) => socket.once(url.protocol === "https:" ? "secureConnect" : "connect", () => clearTimeout(connecting)));
    request.on("error", reject);
    // The last event of every request. After a response or an error this rejection changes nothing.
    request.on("close", () => {
      clearTimeout(connecting);
      reject(unanswered());
    });
    request.end();
  });
