import http from "node:http";
import https from "node:https";
import { isIPv4, type LookupFunction } from "node:net";
import { Readable, pipeline } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

/**
 * The relay's transport: one GET whose connection can only go to `addresses`, the ones the SSRF guard
 * just checked. `fetch` resolves the name a second time when it connects, which is the DNS-rebinding
 * window; `node:http` takes a `lookup`, so the name is never resolved again. Redirects are not followed
 * (`fetchPublic` does that by hand, guarding every hop). TLS still verifies the certificate against the
 * URL's hostname. An IP-literal URL never calls `lookup`; the guard checked the literal itself.
 */
export type PinnedInit = { headers: Record<string, string>; signal?: AbortSignal };
export type PinnedFetch = (url: URL, init: PinnedInit, addresses: string[]) => Promise<Response>;

const DECODERS: Record<string, () => NodeJS.ReadWriteStream> = {
  gzip: createGunzip,
  "x-gzip": createGunzip,
  deflate: createInflate,
  br: createBrotliDecompress,
};
// A Response cannot carry a body with these.
const NO_BODY = [204, 205, 304];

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
      { agent: false, headers: { "accept-encoding": "gzip, deflate, br", ...init.headers }, signal: init.signal, lookup },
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
          const decode = DECODERS[(res.headers["content-encoding"] ?? "").trim().toLowerCase()];
          const body = decode ? pipeline(res, decode(), () => {}) : res;
          resolve(new Response(Readable.toWeb(body as Readable) as ReadableStream<Uint8Array>, { status, headers }));
        } catch (error) {
          res.destroy();
          reject(error);
        }
      },
    );
    request.on("error", reject);
    request.end();
  });
