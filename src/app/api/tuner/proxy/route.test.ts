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

import { GET as proxy, HEAD as head, maxDuration } from "@/app/api/tuner/proxy/route";
import { GET as session } from "@/app/api/tuner/session/route";
import { TUNER_LIMITS, resetTunerLimits, spendTunerBytes, tunerInFlight } from "@/lib/tunerLimits";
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
    // The constants are literal types (`lease: 20`); a test gives one another number.
    const shrink = (limits: Partial<Record<keyof typeof real, number>>) => Object.assign(TUNER_LIMITS, limits);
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
      expect(tunerInFlight("user1")).toBe(0);
    });

    // What the reviewers ran: 2 MiB of one-character lines under a 300-character `ua` came to 359 MiB.
    it("is 502 for a manifest whose rewrite would pass the limit, charging nothing and logging no URL", async () => {
      const hostile = "#EXT-X-VERSION:3\n" + "a\n".repeat(1_000_000);
      expect(Buffer.byteLength(hostile)).toBeLessThan(TUNER_LIMITS.manifestBytes);
      upstream.mockResolvedValueOnce(new Response(hostile, { headers: { "content-type": "application/vnd.apple.mpegurl" } }));
      const res = await proxy(req("https://93.184.216.34/get.php?username=u&password=p", {}, `&ua=${"u".repeat(300)}`));
      expect(res.status).toBe(502);
      expect(await res.text()).toBe('{"error":"upstream"}');
      expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY);
      expect(console.warn).toHaveBeenCalledWith("/api/tuner/proxy failed", { name: "RangeError", code: "TUNER_MANIFEST_TOO_LARGE" });
      expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/password|93\.184/);
      expect(tunerInFlight("user1")).toBe(0);
      // Nothing was taken from the byte budget: all of the burst is still there to spend.
      expect(spendTunerBytes("user1", TUNER_LIMITS.byteBurst - 1)).toBe(true);
    });

    it("still rewrites a manifest that stays under the limit, however long its header params", async () => {
      shrink({ rewrittenBytes: 4_000 });
      const hls = { headers: { "content-type": "application/vnd.apple.mpegurl" } };
      const manifest = "#EXTM3U\n#EXT-X-VERSION:3\nseg-1.ts\nseg-2.ts\n";
      upstream.mockImplementation(async () => new Response(manifest, hls));
      const fits = await proxy(req("https://93.184.216.34/index.m3u8", {}, `&ua=${"u".repeat(1_000)}`));
      expect(fits.status).toBe(200);
      expect((await fits.text()).split("\n")).toHaveLength(5);
      expect((await proxy(req("https://93.184.216.34/index.m3u8", {}, `&ua=${"u".repeat(2_000)}`))).status).toBe(502);
    });

    describe("requests in flight", () => {
      const TARGET = "https://93.184.216.34/live.ts";
      const held = () => tunerInFlight("user1");
      const video = (body: BodyInit | null, status = 200) => new Response(body, { status, headers: { "content-type": "video/mp2t" } });
      /** An upstream body that stays open until the test ends it. */
      const open = () => {
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const cancel = vi.fn();
        const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c), cancel });
        return { body, cancel, end: () => controller.close(), fail: () => controller.error(new Error("reset")) };
      };
      /** A relay request whose upstream body is still open: one slot held. */
      const streaming = async (signal?: AbortSignal) => {
        const source = open();
        upstream.mockResolvedValueOnce(video(source.body));
        const res = await proxy(new Request(req(TARGET), { signal }));
        expect(res.status).toBe(200);
        return { ...source, res };
      };

      it("is 429 with Retry-After 1 past the cap, charging nothing, and lets the next one in once a response has ended", async () => {
        shrink({ lease: 1 }); // every admitted request buys a lease, so a charge would show
        const streams = [];
        for (let i = 0; i < TUNER_LIMITS.inFlight; i++) streams.push(await streaming());
        expect(held()).toBe(TUNER_LIMITS.inFlight);
        expect(mockLease).toHaveBeenCalledTimes(TUNER_LIMITS.inFlight);

        // Before the limits and before the url is read: a malformed url is still this 429.
        await refused(await proxy(req("not a url")), "1");
        await refused(await proxy(req(TARGET)), "1");
        expect(mockLease).toHaveBeenCalledTimes(TUNER_LIMITS.inFlight);
        expect(upstream).toHaveBeenCalledTimes(TUNER_LIMITS.inFlight);
        expect(held()).toBe(TUNER_LIMITS.inFlight);

        // Another user's slots are their own.
        mockAccount.mockResolvedValueOnce({ id: "user2", emailVerified: true });
        upstream.mockResolvedValueOnce(video("x"));
        expect((await proxy(req(TARGET))).status).toBe(200);

        streams[0].end();
        await streams[0].res.arrayBuffer();
        expect(held()).toBe(TUNER_LIMITS.inFlight - 1);
        upstream.mockResolvedValueOnce(video("x"));
        expect((await proxy(req(TARGET))).status).toBe(200);
      });

      // Tuner tints every channel tile from its logo, loaded through the relay with `new Image()`: 60 rows of
      // the guide or 200 of the channel panel, all at once. hls.js takes a 4xx as final, so a 429 on the
      // segment or the playlist behind them stops playback.
      describe("requests for an image (Sec-Fetch-Dest: image)", () => {
        const IMAGE = { "sec-fetch-site": "same-origin", "sec-fetch-dest": "image" };
        const LOGO = "https://93.184.216.34/logos/1.png";
        /** Every request that reaches the upstream gets a body that stays open, so its slot stays taken. */
        const slowUpstream = () => {
          const sources: ReturnType<typeof open>[] = [];
          upstream.mockImplementation(async () => {
            const source = open();
            sources.push(source);
            return video(source.body);
          });
          return sources;
        };

        it("cannot take the slots playback needs: a screenful of logos gets a few, the rest 429 at once, uncharged", async () => {
          shrink({ lease: 1 }); // every admitted request buys a lease, so a charge would show
          const sources = slowUpstream();
          const screenful = await Promise.all(Array.from({ length: 60 }, () => proxy(req(LOGO, IMAGE))));
          const admitted = screenful.filter((res) => res.status === 200);
          expect(admitted).toHaveLength(TUNER_LIMITS.inFlightImages);
          for (const res of screenful.filter((res) => res.status !== 200)) await refused(res, "1");
          expect(held()).toBe(TUNER_LIMITS.inFlightImages);
          expect(upstream).toHaveBeenCalledTimes(TUNER_LIMITS.inFlightImages);
          expect(mockLease).toHaveBeenCalledTimes(TUNER_LIMITS.inFlightImages);

          // Two streams with separate audio at their peak, behind all of that: every request gets through,
          // whether hls.js makes it (`empty`), a media element does, or the browser names nothing.
          for (const dest of ["empty", "empty", "empty", "empty", "video", "audio", null, null]) {
            const res = await proxy(req(TARGET, dest ? { "sec-fetch-site": "same-origin", "sec-fetch-dest": dest } : {}));
            expect(res.status).toBe(200);
          }
          expect(held()).toBe(TUNER_LIMITS.inFlight);
          await refused(await proxy(req(TARGET)), "1"); // the cap itself still holds for everything

          // A logo that has loaded gives its slot back like any other response, and playback can have it.
          sources[0].end();
          await Promise.race(admitted.map((res) => res.arrayBuffer()));
          expect(held()).toBe(TUNER_LIMITS.inFlight - 1);
          await refused(await proxy(req(LOGO, IMAGE)), "1");
          expect((await proxy(req(TARGET))).status).toBe(200);
          expect(held()).toBe(TUNER_LIMITS.inFlight);
        });

        it("gets a slot only while fewer requests are in flight than images may take, whatever those are", async () => {
          const sources = slowUpstream();
          const playing = [];
          for (let i = 0; i < TUNER_LIMITS.inFlightImages; i++) playing.push(await proxy(req(TARGET))); // one stream at its peak
          expect(playing.map((res) => res.status)).toEqual(playing.map(() => 200));
          await refused(await proxy(req(LOGO, IMAGE)), "1");
          expect(upstream).toHaveBeenCalledTimes(TUNER_LIMITS.inFlightImages);

          // A segment finishes: there is room for one tint, and only one.
          sources[0].end();
          await playing[0].arrayBuffer();
          const tint = await proxy(req(LOGO, IMAGE));
          expect(tint.status).toBe(200);
          await refused(await proxy(req(LOGO, IMAGE)), "1");

          // Dropped by the browser before it loaded: the slot comes back, as for any response.
          await tint.body!.cancel();
          expect(sources.at(-1)!.cancel).toHaveBeenCalled();
          expect(held()).toBe(TUNER_LIMITS.inFlightImages - 1);

          // And a logo whose host fails is a 502 that leaves nothing held.
          upstream.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
          expect((await proxy(req(LOGO, IMAGE))).status).toBe(502);
          expect(held()).toBe(TUNER_LIMITS.inFlightImages - 1);
        });
      });

      it("comes after the verified check: an unverified account at the cap is still 403, and takes no slot", async () => {
        for (let i = 0; i < TUNER_LIMITS.inFlight; i++) await streaming();
        mockAccount.mockResolvedValue({ id: "user1", emailVerified: false });
        expect(await (await proxy(req(TARGET))).json()).toEqual({ error: "unverified" });
        resetTunerLimits();
        expect(await (await proxy(req(TARGET))).json()).toEqual({ error: "unverified" });
        expect(held()).toBe(0);
      });

      describe("gives the slot back", () => {
        it("when the body has been read to its end, and not before", async () => {
          const { res, end } = await streaming();
          expect(held()).toBe(1);
          end();
          await res.arrayBuffer();
          expect(held()).toBe(0);
        });

        it("when the client cancels the body", async () => {
          const { res, cancel } = await streaming();
          await res.body!.cancel();
          expect(cancel).toHaveBeenCalledTimes(1);
          expect(held()).toBe(0);
        });

        it("when the client goes away and nothing ever touches the body (Next drops such a response unread)", async () => {
          const gone = new AbortController();
          await streaming(gone.signal);
          expect(held()).toBe(1);
          gone.abort();
          expect(held()).toBe(0);
        });

        it("when the client had already gone before the slot was taken", async () => {
          await streaming(AbortSignal.abort());
          expect(held()).toBe(0);
        });

        it("only when the work is done, for a client that goes away while the upstream is still being fetched", async () => {
          for (const outcome of ["fails", "answers"] as const) {
            const gone = new AbortController();
            let settle!: { resolve: (res: Response) => void; reject: (error: Error) => void };
            upstream.mockImplementationOnce(() => new Promise<Response>((resolve, reject) => void (settle = { resolve, reject })));
            const answer = proxy(new Request(req(TARGET), { signal: gone.signal }));
            await vi.waitFor(() => expect(settle).toBeDefined());
            gone.abort();
            // Still at work (a connection the signal is ending, or a name lookup nothing can end): not free yet.
            expect(held()).toBe(1);
            if (outcome === "fails") settle.reject(new Error("aborted"));
            else settle.resolve(video(open().body)); // the headers had arrived: Next will drop this body unread
            expect((await answer).status).toBe(outcome === "fails" ? 502 : 200);
            expect(held()).toBe(0);
          }
        });

        it("once, not twice: a client that goes away and whose body is then cancelled frees one slot", async () => {
          const gone = new AbortController();
          const first = await streaming(gone.signal);
          await streaming();
          gone.abort();
          await first.res.body!.cancel();
          expect(held()).toBe(1);
        });

        it("when the upstream fails in the middle of the body", async () => {
          const { res, fail } = await streaming();
          fail();
          await expect(res.arrayBuffer()).rejects.toThrow("reset");
          expect(held()).toBe(0);
        });

        it("when the response is cut at the byte cap", async () => {
          shrink({ responseBytes: 10 });
          upstream.mockResolvedValueOnce(video(new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(6)) })));
          const res = await proxy(req(TARGET));
          expect(held()).toBe(1);
          await expect(res.arrayBuffer()).rejects.toThrow("tuner relay byte cap");
          expect(held()).toBe(0);
        });

        it("when the upstream fails before its headers, on the first hop or after a redirect (502)", async () => {
          upstream.mockRejectedValueOnce(new Error("refused"));
          expect((await proxy(req(TARGET))).status).toBe(502);
          upstream.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://93.184.216.35/b" } })).mockRejectedValueOnce(new Error("refused"));
          expect((await proxy(req(TARGET))).status).toBe(502);
          expect(held()).toBe(0);
        });

        it("when a guard refuses: the lease (429), a throttle that throws (429), the url (400), the SSRF guard (403), a redirect to a private address (403)", async () => {
          expect((await proxy(req("not a url"))).status).toBe(400);
          expect((await proxy(req("http://127.0.0.1/"))).status).toBe(403);
          upstream.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } }));
          expect((await proxy(req(TARGET))).status).toBe(403);
          expect(held()).toBe(0);

          resetTunerLimits();
          mockLease.mockRejectedValueOnce(new Error("db down"));
          expect((await proxy(req(TARGET))).status).toBe(429);
          expect(held()).toBe(0);

          resetTunerLimits();
          mockLease.mockResolvedValue(false);
          expect((await proxy(req(TARGET))).status).toBe(429);
          expect((await proxy(req(TARGET))).status).toBe(429); // the remembered refusal
          expect(held()).toBe(0);
        });

        it("when the answer is a rewritten manifest, or a manifest whose upstream fails while it is buffered", async () => {
          const hls = { headers: { "content-type": "application/vnd.apple.mpegurl" } };
          upstream.mockResolvedValueOnce(new Response("#EXTM3U\n#EXT-X-VERSION:3\nseg.ts\n", hls));
          expect((await proxy(req("https://93.184.216.34/index.m3u8"))).status).toBe(200);
          expect(held()).toBe(0); // nothing of the upstream is left to read: the slot does not wait for the client

          const broken = new ReadableStream<Uint8Array>({ pull: (c) => c.error(new Error("reset")) });
          upstream.mockResolvedValueOnce(new Response(broken, hls));
          expect((await proxy(req("https://93.184.216.34/index.m3u8"))).status).toBe(502);
          expect(held()).toBe(0);
        });

        it.each([204, 304])("when the upstream answers %i, which has no body", async (status) => {
          upstream.mockResolvedValueOnce(new Response(null, { status }));
          expect((await proxy(req(TARGET))).status).toBe(status);
          expect(held()).toBe(0);
        });
      });
    });
  });

  describe("HEAD", () => {
    it("is 405: the relay answers GET only, without reading the account, taking a slot or fetching", () => {
      const res = head();
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toBe("GET");
      expect(res.body).toBeNull();
      expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY);
      expect(mockAccount).not.toHaveBeenCalled();
      expect(upstream).not.toHaveBeenCalled();
    });

    // Why it is refused: Next answers a HEAD the route does not implement by running GET and dropping the
    // body, which it neither reads nor cancels, and the request is not aborted either.
    it("would otherwise keep a slot for good: a relayed body nobody reads, cancels or aborts never reports its end", async () => {
      const whole = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(4));
          controller.enqueue(new Uint8Array(4));
          controller.close(); // the upstream has sent everything
        },
      });
      upstream.mockResolvedValueOnce(new Response(whole, { headers: { "content-type": "video/mp2t" } }));
      expect((await proxy(req("https://93.184.216.34/seg.ts"))).status).toBe(200);
      await new Promise((done) => setTimeout(done, 20));
      expect(tunerInFlight("user1")).toBe(1);
    });
  });
});
