// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PinnedFetch } from "@/lib/tunerFetch";

// The relay no longer calls fetch(): its transport is `pinnedFetch`, which these tests stand in for.
const { mockCurrentUserId, upstream } = vi.hoisted(() => ({
  mockCurrentUserId: vi.fn(),
  upstream: vi.fn<PinnedFetch>(),
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/tunerFetch", () => ({ pinnedFetch: upstream }));

import { GET as proxy } from "@/app/api/tuner/proxy/route";
import { GET as session } from "@/app/api/tuner/session/route";

const SECURITY = {
  "content-security-policy": "sandbox; default-src 'none'",
  "x-content-type-options": "nosniff",
  "cache-control": "no-store",
  "cross-origin-resource-policy": "same-origin",
  "referrer-policy": "no-referrer",
};
const req = (target: string | null, headers: Record<string, string> = {}, extra = "") =>
  new Request(`http://localhost/api/tuner/proxy${target === null ? "" : `?url=${encodeURIComponent(target)}${extra}`}`, { headers });

beforeEach(() => {
  vi.stubEnv("TUNER_PROXY", "1");
  mockCurrentUserId.mockResolvedValue("user1");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("GET /api/tuner/session", () => {
  it("is 401 signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    const res = await session();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("names the user and says whether the relay is on", async () => {
    const on = await session();
    expect(on.status).toBe(200);
    expect(await on.json()).toEqual({ userId: "user1", relay: true });
    expect(on.headers.get("cache-control")).toBe("no-store");
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("TUNER_PROXY", value);
      expect(await (await session()).json()).toEqual({ userId: "user1", relay: false });
    }
  });
});

describe("GET /api/tuner/proxy", () => {
  it("is 503 while the relay is off, before anything else", async () => {
    vi.stubEnv("TUNER_PROXY", "");
    const res = await proxy(req("https://93.184.216.34/a", { "sec-fetch-site": "cross-site" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "relayOff" });
    expect(mockCurrentUserId).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each(["cross-site", "same-site"])("is 403 for a %s request, before the session is read", async (site) => {
    const res = await proxy(req("https://93.184.216.34/a", { "sec-fetch-site": site }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(mockCurrentUserId).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it("is 401 signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    const res = await proxy(req("https://93.184.216.34/a", { "sec-fetch-site": "same-origin" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([null, "", "file:///etc/passwd", "ftp://example.com/a", "/relative"])("is 400 for the url %s", async (target) => {
    const res = await proxy(req(target));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid" });
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each(["http://127.0.0.1:3187/", "http://169.254.169.254/", "http://localhost/", "http://[::1]/", "http://2130706433/"])(
    "refuses %s without a request",
    async (target) => {
      const res = await proxy(req(target));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "blocked" });
      expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY);
      expect(upstream).not.toHaveBeenCalled();
    },
  );

  it("refuses a redirect to a private address", async () => {
    upstream.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/" } }));
    const res = await proxy(req("https://93.184.216.34/a"));
    expect(res.status).toBe(403);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("relays a segment: status, range and media headers through, no cookies either way", async () => {
    upstream.mockResolvedValueOnce(
      new Response("abc", {
        status: 206,
        headers: { "content-type": "video/mp2t", "content-range": "bytes 0-2/10", "accept-ranges": "bytes", "content-length": "3", "set-cookie": "a=b" },
      }),
    );
    const res = await proxy(
      req("https://93.184.216.34/seg.ts", { range: "bytes=0-2", cookie: "next-auth.session-token=secret", authorization: "Bearer secret" }, "&ua=Player&ref=https%3A%2F%2Fref.example%2F"),
    );
    expect(res.status).toBe(206);
    expect(await res.text()).toBe("abc");
    expect(Object.fromEntries(res.headers)).toEqual({
      ...SECURITY,
      "content-type": "video/mp2t",
      "content-range": "bytes 0-2/10",
      "accept-ranges": "bytes",
      "content-length": "3",
    });
    const [url, init, addresses] = upstream.mock.calls[0];
    expect(String(url)).toBe("https://93.184.216.34/seg.ts");
    expect(addresses).toEqual(["93.184.216.34"]); // the connection is pinned to what the guard checked
    expect(init).toMatchObject({ headers: { "user-agent": "Player", referer: "https://ref.example/", range: "bytes=0-2" } });
    expect(JSON.stringify(init?.headers)).not.toMatch(/secret|cookie|authorization/i);
  });

  it("rewrites an HLS manifest against the final URL, keeping the header params", async () => {
    upstream
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://93.184.216.35/live/index.m3u8" } }))
      .mockResolvedValueOnce(
        new Response('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k.key"\n#EXTINF:6,\nseg-1.ts\n', {
          headers: { "content-type": "application/vnd.apple.mpegurl", "content-length": "999" },
        }),
      );
    const res = await proxy(req("https://93.184.216.34/play", {}, "&ua=Player"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBeNull();
    expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY);
    expect(await res.text()).toBe(
      [
        "#EXTM3U",
        `#EXT-X-KEY:METHOD=AES-128,URI="/api/tuner/proxy?url=${encodeURIComponent("https://93.184.216.35/live/k.key")}&ua=Player"`,
        "#EXTINF:6,",
        `/api/tuner/proxy?url=${encodeURIComponent("https://93.184.216.35/live/seg-1.ts")}&ua=Player`,
        "",
      ].join("\n"),
    );
  });

  it("leaves an .m3u8 that is not HLS (an IPTV channel list) as it is", async () => {
    const list = "#EXTM3U\n#EXTINF:-1,Channel\nhttp://93.184.216.34/ch1\n";
    upstream.mockResolvedValueOnce(new Response(list, { headers: { "content-type": "text/plain" } }));
    expect(await (await proxy(req("https://93.184.216.34/list.m3u8"))).text()).toBe(list);
  });

  it("is 502 when the upstream fails, without its error text or the URL in the log", async () => {
    upstream.mockRejectedValueOnce(Object.assign(new TypeError("fetch failed for https://93.184.216.34/get.php?username=u&password=p"), { cause: { code: "ECONNREFUSED" } }));
    const res = await proxy(req("https://93.184.216.34/get.php?username=u&password=p"));
    expect(res.status).toBe(502);
    expect(await res.text()).toBe('{"error":"upstream"}');
    expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY);
    expect(console.warn).toHaveBeenCalledWith("/api/tuner/proxy failed", { name: "TypeError", code: "ECONNREFUSED" });
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/password|93\.184/);
  });
});
