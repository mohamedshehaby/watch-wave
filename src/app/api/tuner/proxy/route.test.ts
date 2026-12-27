// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PinnedFetch } from "@/lib/tunerFetch";

// The relay no longer calls fetch(): its transport is `pinnedFetch`, which these tests stand in for.
const { mockAccount, mockLease, upstream } = vi.hoisted(() => ({
  mockAccount: vi.fn(),
  mockLease: vi.fn(),
  upstream: vi.fn<PinnedFetch>(),
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentAccount: mockAccount }));
vi.mock("@/lib/authTokens", () => ({ allowTunerLease: mockLease }));
vi.mock("@/lib/tunerFetch", () => ({ pinnedFetch: upstream }));

import { GET as proxy, maxDuration } from "@/app/api/tuner/proxy/route";
import { GET as session } from "@/app/api/tuner/session/route";
import { TUNER_LIMITS, resetTunerLimits } from "@/lib/tunerLimits";
import { MAX_REDIRECTS } from "@/lib/tunerProxy";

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
  resetTunerLimits();
  mockLease.mockResolvedValue(true);
  mockAccount.mockResolvedValue({ id: "user1", emailVerified: true });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("GET /api/tuner/session", () => {
  it("is 401 signed out", async () => {
    mockAccount.mockResolvedValue(null);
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

  it("says the relay is off to an account whose email is not verified, so the bundle never tries it", async () => {
    mockAccount.mockResolvedValue({ id: "user1", emailVerified: false });
    const res = await session();
    expect(res.status).toBe(200); // still signed in: Tuner loads and plays what the browser reaches directly
    expect(await res.json()).toEqual({ userId: "user1", relay: false });
  });
});

describe("GET /api/tuner/proxy", () => {
  it("is 503 while the relay is off, before anything else", async () => {
    vi.stubEnv("TUNER_PROXY", "");
    const res = await proxy(req("https://93.184.216.34/a", { "sec-fetch-site": "cross-site" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "relayOff" });
    expect(mockAccount).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each(["cross-site", "same-site"])("is 403 for a %s request, before the session is read", async (site) => {
    const res = await proxy(req("https://93.184.216.34/a", { "sec-fetch-site": site }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(mockAccount).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it("is 401 signed out", async () => {
    mockAccount.mockResolvedValue(null);
    const res = await proxy(req("https://93.184.216.34/a", { "sec-fetch-site": "same-origin" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
    expect(upstream).not.toHaveBeenCalled();
  });

  describe("an account whose email is not verified", () => {
    beforeEach(() => mockAccount.mockResolvedValue({ id: "user1", emailVerified: false }));

    it("is 403 unverified, before any limit is charged and before the url is read", async () => {
      for (const target of ["https://93.184.216.34/a", "not a url", "http://127.0.0.1/"]) {
        const res = await proxy(req(target, { "sec-fetch-site": "same-origin" }));
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ error: "unverified" });
        expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY);
      }
      expect(mockLease).not.toHaveBeenCalled();
      expect(upstream).not.toHaveBeenCalled();
      // Nothing was taken from the bucket either: once verified, the whole burst is still there.
      mockAccount.mockResolvedValue({ id: "user1", emailVerified: true });
      upstream.mockImplementation(async () => new Response("x"));
      vi.useFakeTimers({ now: Date.now() });
      try {
        for (let i = 0; i < TUNER_LIMITS.burst; i++) expect((await proxy(req("https://93.184.216.34/a"))).status).toBe(200);
        expect((await proxy(req("https://93.184.216.34/a"))).status).toBe(429);
      } finally {
        vi.useRealTimers();
      }
    });

    it("comes after the relay switch, the same-origin check and the signed-in check", async () => {
      expect((await proxy(req("https://93.184.216.34/a", { "sec-fetch-site": "cross-site" }))).status).toBe(403);
      expect(mockAccount).not.toHaveBeenCalled(); // `forbidden`, decided without reading the account
      mockAccount.mockResolvedValue(null);
      expect(await (await proxy(req("https://93.184.216.34/a"))).json()).toEqual({ error: "unauthenticated" });
      vi.stubEnv("TUNER_PROXY", "");
      expect(await (await proxy(req("https://93.184.216.34/a"))).json()).toEqual({ error: "relayOff" });
    });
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

  describe("upstream timeouts", () => {
    const timeouts = { connectMs: TUNER_LIMITS.connectMs, idleMs: TUNER_LIMITS.idleMs };

    it("gives every redirect hop the connect and idle timeouts", async () => {
      upstream
        .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://93.184.216.35/b" } }))
        .mockResolvedValueOnce(new Response("ok"));
      expect((await proxy(req("https://93.184.216.34/a"))).status).toBe(200);
      expect(upstream.mock.calls.map(([url, init]) => [String(url), init.connectMs, init.idleMs])).toEqual([
        ["https://93.184.216.34/a", timeouts.connectMs, timeouts.idleMs],
        ["https://93.184.216.35/b", timeouts.connectMs, timeouts.idleMs],
      ]);
    });

    it("lets a full redirect chain time out on every connection within the function's own limit", () => {
      expect(TUNER_LIMITS.connectMs * (MAX_REDIRECTS + 1)).toBeLessThan(maxDuration * 1000);
      expect(TUNER_LIMITS.idleMs).toBeLessThan(maxDuration * 1000);
    });

    // What `pinnedFetch` rejects with (src/lib/tunerFetch.test.ts runs the real timers against a real socket).
    it.each(["TUNER_CONNECT_TIMEOUT", "TUNER_IDLE_TIMEOUT"])("is 502 when the upstream fails with %s, on the first hop or a later one", async (code) => {
      const timedOut = () => Object.assign(new Error("upstream timed out"), { name: "TimeoutError", code });
      upstream.mockRejectedValueOnce(timedOut());
      const first = await proxy(req("https://93.184.216.34/get.php?username=u&password=p"));
      expect(first.status).toBe(502);
      expect(await first.json()).toEqual({ error: "upstream" });
      expect(Object.fromEntries(first.headers)).toMatchObject(SECURITY);
      expect(console.warn).toHaveBeenCalledWith("/api/tuner/proxy failed", { name: "TimeoutError", code });

      upstream
        .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://93.184.216.35/b" } }))
        .mockRejectedValueOnce(timedOut());
      const later = await proxy(req("https://93.184.216.34/a"));
      expect(later.status).toBe(502);
      expect(await later.json()).toEqual({ error: "upstream" });
      expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/password|93\.184/);
    });
  });

  describe("limits", () => {
    const real = { ...TUNER_LIMITS };
    const shrink = (limits: Partial<typeof real>) => Object.assign(TUNER_LIMITS, limits);
    afterEach(() => void Object.assign(TUNER_LIMITS, real));

    const refused = async (res: Response, retryAfter: string) => {
      expect(res.status).toBe(429);
      expect(await res.json()).toEqual({ error: "rateLimited" });
      expect(res.headers.get("retry-after")).toBe(retryAfter);
      expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY);
    };

    it("is 429 with Retry-After when the lease is refused, before the url is read or fetched", async () => {
      mockLease.mockResolvedValue(false);
      await refused(await proxy(req("not a url")), String(TUNER_LIMITS.blockSeconds));
      // The refusal is remembered: the next request asks the database nothing.
      await refused(await proxy(req("https://93.184.216.34/a")), String(TUNER_LIMITS.blockSeconds));
      expect(mockLease).toHaveBeenCalledTimes(1);
      expect(mockLease).toHaveBeenCalledWith("user1");
      expect(upstream).not.toHaveBeenCalled();
    });

    it("is not reached signed out or cross-site", async () => {
      mockAccount.mockResolvedValue(null);
      expect((await proxy(req("https://93.184.216.34/a"))).status).toBe(401);
      expect((await proxy(req("https://93.184.216.34/a", { "sec-fetch-site": "cross-site" }))).status).toBe(403);
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("fails closed when the throttle throws, logging name and code only", async () => {
      mockLease.mockRejectedValue(Object.assign(new Error("db down at postgres://u:p@host"), { code: "P1001" }));
      await refused(await proxy(req("https://93.184.216.34/a")), String(TUNER_LIMITS.blockSeconds));
      expect(upstream).not.toHaveBeenCalled();
      expect(console.warn).toHaveBeenCalledWith("/api/tuner/proxy throttle failed", { name: "Error", code: "P1001" });
      expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/postgres|93\.184/);
    });

    it("asks the database once per lease, not per request, and refuses past the burst", async () => {
      upstream.mockImplementation(async () => new Response("x"));
      vi.useFakeTimers({ now: Date.now() }); // a frozen clock: the bucket does not refill mid-test
      try {
        for (let i = 0; i < TUNER_LIMITS.lease * 2; i++) expect((await proxy(req("https://93.184.216.34/a"))).status).toBe(200);
        expect(mockLease).toHaveBeenCalledTimes(2);
        for (let i = TUNER_LIMITS.lease * 2; i < TUNER_LIMITS.burst; i++) await proxy(req("https://93.184.216.34/a"));
        await refused(await proxy(req("https://93.184.216.34/a")), "1");
        expect(upstream).toHaveBeenCalledTimes(TUNER_LIMITS.burst);
        expect(mockLease).toHaveBeenCalledTimes(TUNER_LIMITS.burst / TUNER_LIMITS.lease);
      } finally {
        vi.useRealTimers();
      }
    });

    it("cuts a response past the byte cap and stops reading the upstream", async () => {
      shrink({ responseBytes: 10 });
      const cancel = vi.fn();
      let sent = 0;
      const endless = new ReadableStream<Uint8Array>({ pull: (c) => (sent++, c.enqueue(new Uint8Array(6))), cancel });
      upstream.mockResolvedValueOnce(new Response(endless, { headers: { "content-type": "video/mp2t" } }));
      const res = await proxy(req("https://93.184.216.34/live.ts"));
      expect(res.status).toBe(200);
      const reader = res.body!.getReader();
      expect((await reader.read()).value).toHaveLength(6);
      await expect(reader.read()).rejects.toThrow("tuner relay byte cap");
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(sent).toBeLessThan(5);
    });

    it("streams an oversized mpegurl body through instead of holding it in memory", async () => {
      shrink({ manifestBytes: 8 });
      const list = "#EXTM3U\n#EXT-X-FAKE\n#EXTINF:-1,Channel\nhttp://93.184.216.34/ch1\n";
      upstream.mockResolvedValueOnce(new Response(list, { headers: { "content-type": "audio/x-mpegurl", "content-length": String(list.length) } }));
      const res = await proxy(req("https://93.184.216.34/get.php"));
      expect(res.headers.get("content-length")).toBe(String(list.length));
      expect(await res.text()).toBe(list); // not rewritten
    });
  });
});
