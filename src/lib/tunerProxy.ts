import { lookup } from "node:dns/promises";
import { BlockList, isIP, isIPv4 } from "node:net";
import { pinnedFetch, type PinnedFetch, type PinnedInit } from "@/lib/tunerFetch";

/**
 * The pure rules of `GET /api/tuner/proxy`, the relay Tuner (served from /tuner/) loads streams and
 * playlists through. The URL comes from a signed-in visitor, so everything here assumes it is hostile:
 * the relay must never reach this deployment's own network, and nothing it returns may run on this origin.
 */

export const PROXY_PATH = "/api/tuner/proxy";
export const MAX_REDIRECTS = 5;
/** What Tuner's own proxy sends when the playlist names no User-Agent: IPTV hosts often refuse a browser's. */
export const DEFAULT_USER_AGENT = "VLC/3.0.20 LibVLC/3.0.20";

/** The guard said no: a private, loopback, link-local or otherwise internal address, or too many redirects. */
export class ProxyRefusal extends Error {
  name = "ProxyRefusal";
}

const PRIVATE_V4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3], // multicast, reserved, broadcast
] as const) {
  PRIVATE_V4.addSubnet(net, bits, "ipv4");
}

/** The eight 16-bit groups of an IPv6 address, or null (a zone id, not an address). */
function ipv6Groups(ip: string): number[] | null {
  let host: string;
  try {
    // WHATWG serialisation: lower-case hex groups, one `::`, no dotted tail.
    host = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  } catch {
    return null;
  }
  const [head, tail] = host.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return groups.length === 8 ? groups.map((group) => parseInt(group, 16)) : null;
}

/** True only for an IP literal the relay may connect to. Anything unparseable is not public. */
export function isPublicAddress(ip: string): boolean {
  if (isIPv4(ip)) return !PRIVATE_V4.check(ip, "ipv4");
  const g = ipv6Groups(ip);
  if (!g) return false;
  const v4 = `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  const zeroTo = (end: number, from = 0) => g.slice(from, end).every((group) => group === 0);
  // ::a.b.c.d (IPv4-compatible; covers `::` and `::1`), ::ffff:a.b.c.d (IPv4-mapped), 64:ff9b::a.b.c.d (NAT64).
  if (zeroTo(5) && (g[5] === 0 || g[5] === 0xffff)) return !PRIVATE_V4.check(v4, "ipv4");
  if (g[0] === 0x64 && g[1] === 0xff9b && zeroTo(6, 2)) return !PRIVATE_V4.check(v4, "ipv4");
  // Everything else is refused unless it is global unicast (2000::/3). That alone covers unique local,
  // link-local, multicast, IPv4-translated (::ffff:0:a.b.c.d) and the local NAT64 prefix (64:ff9b:1::/48).
  if ((g[0] & 0xe000) !== 0x2000) return false;
  // Inside 2000::/3, the ranges that tunnel to an IPv4 address or are never routed:
  if (g[0] === 0x2002) return false; // 2002::/16 6to4 (embeds an IPv4 address, private ones included)
  if (g[0] === 0x2001 && g[1] < 0x200) return false; // 2001::/23 protocol assignments: Teredo (2001::/32), ORCHID
  if (g[0] === 0x2001 && g[1] === 0xdb8) return false; // 2001:db8::/32 documentation
  return true;
}

export type Resolve = (host: string) => Promise<string[]>;
// ponytail: `dns.lookup` is getaddrinfo on libuv's pool of four threads and has no timeout of its own: the
// OS resolver's applies, before the relay's connect timeout even starts, and a few names that resolve
// slowly hold up every other lookup, file read and gzip on the instance. The relay's slot is held through
// it, so one user has at most `TUNER_LIMITS.inFlight` of them running. A `dns.Resolver` with `timeout` and
// `tries` (c-ares: off the pool, and it does not read the hosts file) is the upgrade before the relay is
// public.
const resolveAll: Resolve = async (host) => (await lookup(host, { all: true })).map((entry) => entry.address);

/**
 * The addresses the relay may connect to for a URL's hostname, or null: an IP literal is checked as is,
 * a name must resolve and every address it resolves to must be public. The connection is then made to
 * these addresses only (`pinnedFetch`), never to a second resolution of the name.
 */
export async function resolvePublic(hostname: string, resolve: Resolve = resolveAll): Promise<string[] | null> {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || host === "localhost" || /\.(localhost|internal)$/.test(host)) return null;
  if (isIP(host)) return isPublicAddress(host) ? [host] : null;
  const addresses = await resolve(host);
  return addresses.length > 0 && addresses.every(isPublicAddress) ? addresses : null;
}

/** Whether the relay may connect to a URL's hostname at all. */
export const isPublicHost = async (hostname: string, resolve: Resolve = resolveAll): Promise<boolean> =>
  (await resolvePublic(hostname, resolve)) !== null;

/** The `url` param as a URL, or null unless it is absolute http(s). */
export function parseTarget(raw: string | null): URL | null {
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
}

/**
 * Fetches a visitor-supplied URL, following redirects by hand so the guard runs on every hop (a public
 * host may redirect to a private one). Throws `ProxyRefusal` when a hop is not public http(s) or there
 * are more than `MAX_REDIRECTS`; answers the final response and its URL (a manifest's base). Every hop
 * gets the same `init`, so the connect and idle timeouts in it apply to each connection.
 */
export async function fetchPublic(
  target: URL,
  init: PinnedInit,
  resolve: Resolve = resolveAll,
  doFetch: PinnedFetch = pinnedFetch,
): Promise<{ response: Response; url: URL }> {
  let url = target;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const addresses = parseTarget(url.href) ? await resolvePublic(url.hostname, resolve) : null;
    if (!addresses) throw new ProxyRefusal();
    // The connection goes to the addresses just checked and the name is not resolved again, so a host
    // whose DNS answers a public address now and a private one a moment later (rebinding) gains nothing.
    const response = await doFetch(url, init, addresses);
    const location = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
    if (!location || !URL.canParse(location, url)) return { response, url };
    await response.body?.cancel();
    url = new URL(location, url);
  }
  throw new ProxyRefusal();
}

const clean = (value: string | null) => value?.replace(/[\r\n]/g, "") || "";

/**
 * What the relay sends upstream: the playlist's own User-Agent, Referer and Origin (a browser cannot set
 * them, so Tuner passes them as params) and the Range. Never the visitor's cookies or authorization.
 */
export function upstreamHeaders(params: URLSearchParams, range: string | null): Record<string, string> {
  const headers: Record<string, string> = { "user-agent": clean(params.get("ua")) || DEFAULT_USER_AGENT };
  const referer = clean(params.get("ref"));
  const origin = clean(params.get("origin"));
  if (referer) headers.referer = referer;
  if (origin) headers.origin = origin;
  if (range) headers.range = clean(range);
  return headers;
}

/** On every answer of the relay, errors included: a proxied document is inert on this origin and never kept. */
export const SECURITY_HEADERS = {
  "Content-Security-Policy": "sandbox; default-src 'none'",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
};

/** The upstream headers a player needs, plus the security set. Never `set-cookie` or anything else. */
export function responseHeaders(upstream: Headers): Headers {
  const headers = new Headers(SECURITY_HEADERS);
  for (const name of ["content-type", "content-range", "accept-ranges"]) {
    const value = upstream.get(name);
    if (value) headers.set(name, value);
  }
  // fetch() already decoded any content-encoding, so the upstream length would be wrong.
  const length = upstream.get("content-length");
  if (length && !upstream.get("content-encoding")) headers.set("content-length", length);
  return headers;
}

/** The header params of a relay request, carried over to every URI of a rewritten manifest. */
export const extraQuery = (params: URLSearchParams): string =>
  ["ua", "ref", "origin"].map((key) => (params.get(key) ? `&${key}=${encodeURIComponent(params.get(key)!)}` : "")).join("");

export const isHlsManifest = (contentType: string, url: URL): boolean =>
  /mpegurl/i.test(contentType) || /\.m3u8$/i.test(url.pathname);

/**
 * Ported from Tuner's proxy: every URI of an HLS manifest (segment and playlist lines, and `URI="..."`
 * attributes of keys, maps and renditions) goes back through the relay, resolved against the final
 * upstream URL so relative paths keep working.
 *
 * The answer is larger than the manifest, by as much as the manifest's author likes: each URI comes back
 * as a relay URL holding the upstream URL percent-encoded and `extra`, the visitor's own header params, so
 * a line of one character can come back as thousands. So the rewrite counts what it writes, as it writes
 * it (one line can hold any number of `URI="..."` attributes), and throws once the answer would be more
 * than `limit` bytes. The count is the text plus every URI written, so it is never under the answer.
 */
export function rewriteHls(text: string, baseUrl: string, limit: number, extra = ""): string {
  // A name and a code for the log, and nothing of the manifest or its URL.
  const tooLarge = () => Object.assign(new RangeError("rewritten manifest too large"), { code: "TUNER_MANIFEST_TOO_LARGE" });
  let bytes = Buffer.byteLength(text);
  if (bytes > limit) throw tooLarge();
  const proxied = (uri: string) => {
    const via = `${PROXY_PATH}?url=${encodeURIComponent(new URL(uri, baseUrl).href)}${extra}`;
    bytes += Buffer.byteLength(via);
    if (bytes > limit) throw tooLarge();
    return via;
  };
  return text
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) return line.replace(/URI="([^"]+)"/g, (_, uri: string) => `URI="${proxied(uri)}"`);
      return proxied(trimmed);
    })
    .join("\n");
}
