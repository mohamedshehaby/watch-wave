import { lookup } from "node:dns/promises";
import { BlockList, isIP, isIPv4 } from "node:net";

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
  if ((g[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((g[0] & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  return true;
}

export type Resolve = (host: string) => Promise<string[]>;
const resolveAll: Resolve = async (host) => (await lookup(host, { all: true })).map((entry) => entry.address);

/**
 * Whether the relay may connect to a URL's hostname: an IP literal is checked as is, a name must
 * resolve and every address it resolves to must be public.
 */
export async function isPublicHost(hostname: string, resolve: Resolve = resolveAll): Promise<boolean> {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || host === "localhost" || /\.(localhost|internal)$/.test(host)) return false;
  if (isIP(host)) return isPublicAddress(host);
  const addresses = await resolve(host);
  return addresses.length > 0 && addresses.every(isPublicAddress);
}

/** The `url` param as a URL, or null unless it is absolute http(s). */
export function parseTarget(raw: string | null): URL | null {
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
}

/**
 * Fetches a visitor-supplied URL, following redirects by hand so the guard runs on every hop (a public
 * host may redirect to a private one). Throws `ProxyRefusal` when a hop is not public http(s) or there
 * are more than `MAX_REDIRECTS`; answers the final response and its URL (a manifest's base).
 */
export async function fetchPublic(
  target: URL,
  init: { headers: Record<string, string>; signal?: AbortSignal },
  resolve: Resolve = resolveAll,
  doFetch: typeof fetch = fetch,
): Promise<{ response: Response; url: URL }> {
  let url = target;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!parseTarget(url.href) || !(await isPublicHost(url.hostname, resolve))) throw new ProxyRefusal();
    // ponytail: the connection resolves the name again, so a host whose DNS answers a public address to
    // the lookup above and a private one a moment later (DNS rebinding) still gets through. Close it by
    // pinning the checked address: an undici Agent whose `connect.lookup` returns it.
    const response = await doFetch(url, { ...init, redirect: "manual" });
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
 */
export function rewriteHls(text: string, baseUrl: string, extra = ""): string {
  const proxied = (uri: string) => `${PROXY_PATH}?url=${encodeURIComponent(new URL(uri, baseUrl).href)}${extra}`;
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
