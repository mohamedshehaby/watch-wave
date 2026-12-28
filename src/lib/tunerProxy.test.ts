// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_USER_AGENT,
  MAX_REDIRECTS,
  ProxyRefusal,
  extraQuery,
  fetchPublic,
  isHlsManifest,
  isPublicAddress,
  isPublicHost,
  parseTarget,
  responseHeaders,
  rewriteHls,
  upstreamHeaders,
} from "@/lib/tunerProxy";

describe("isPublicAddress", () => {
  it.each([
    "0.0.0.0", "0.1.2.3", "10.0.0.1", "10.255.255.255", "100.64.0.1", "100.127.255.255", "127.0.0.1", "127.255.255.254",
    "169.254.169.254", "169.254.0.1", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.0.0.255", "192.168.0.1", "192.168.255.255",
    "198.18.0.1", "198.19.255.255", "224.0.0.1", "239.255.255.250", "240.0.0.1", "255.255.255.255",
    "::", "::1", "fc00::1", "fdff:ffff::1", "fe80::1", "febf::1", "ff00::1", "ff02::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:10.0.0.1", "::ffff:169.254.169.254", "::ffff:192.168.1.1", "::ffff:0.0.0.0",
    "::127.0.0.1", "64:ff9b::7f00:1", "64:ff9b::10.0.0.1", "64:ff9b::a9fe:a9fe", "64:ff9b::c0a8:101",
    "fe80::1%en0", "", "example.com", "1.2.3", "999.1.1.1", "[::1]",
    // IPv6 forms that wrap or tunnel to an IPv4 address: 6to4, Teredo, the local NAT64 prefix, IPv4-translated.
    "2002:7f00:1::", "2002:a9fe:a9fe::", "2002:c0a8:101::1", "2001::1", "2001:0:4136:e378:8000:63bf:3fff:fdd2",
    "64:ff9b:1::7f00:1", "64:ff9b:1::a9fe:a9fe", "::ffff:0:127.0.0.1", "::ffff:0:a9fe:a9fe",
    // Nothing outside global unicast (2000::/3) is public, and inside it documentation and ORCHID are not.
    "fbff::1", "fe00::1", "fec0::1", "100::1", "1fff::1", "4000::1", "2001:db8::1", "2001:10::1", "2001:1ff::1",
  ])("refuses %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });

  it.each([
    "1.1.1.1", "8.8.8.8", "9.255.255.255", "11.0.0.0", "100.63.255.255", "100.128.0.0", "126.255.255.255", "128.0.0.1",
    "169.253.255.255", "169.255.0.0", "172.15.255.255", "172.32.0.0", "192.0.1.0", "192.167.255.255", "192.169.0.0",
    "198.17.255.255", "198.20.0.0", "223.255.255.255", "93.184.216.34",
    "2606:4700:4700::1111", "2001:4860:4860::8888", "::ffff:8.8.8.8", "::ffff:808:808", "64:ff9b::808:808",
    "2000::1", "2001:200::1", "2003::1", "2a00:1450:4001::200e", "3fff:ffff::1",
  ])("allows %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });
});

describe("isPublicHost", () => {
  const publicDns = vi.fn(async () => ["93.184.216.34"]);

  it.each(["localhost", "LOCALHOST", "localhost.", "app.localhost", "db.internal", "metadata.google.internal", ""])(
    "refuses the name %s without resolving it",
    async (host) => {
      publicDns.mockClear();
      expect(await isPublicHost(host, publicDns)).toBe(false);
      expect(publicDns).not.toHaveBeenCalled();
    },
  );

  it("checks an IP literal directly, brackets and all", async () => {
    publicDns.mockClear();
    expect(await isPublicHost("127.0.0.1", publicDns)).toBe(false);
    expect(await isPublicHost("[::1]", publicDns)).toBe(false);
    expect(await isPublicHost("[::ffff:a9fe:a9fe]", publicDns)).toBe(false);
    expect(await isPublicHost("8.8.8.8", publicDns)).toBe(true);
    expect(await isPublicHost("[2606:4700:4700::1111]", publicDns)).toBe(true);
    expect(publicDns).not.toHaveBeenCalled();
  });

  it("sees through the other spellings of an IPv4 address, as URL normalises them", async () => {
    for (const url of ["http://2130706433/", "http://0x7f.1/", "http://017700000001/", "http://127.1/"]) {
      expect(await isPublicHost(new URL(url).hostname, publicDns)).toBe(false);
    }
  });

  it("needs every resolved address to be public", async () => {
    expect(await isPublicHost("example.com", async () => ["93.184.216.34", "2606:4700:4700::1111"])).toBe(true);
    expect(await isPublicHost("example.com", async () => ["93.184.216.34", "10.0.0.5"])).toBe(false);
    expect(await isPublicHost("example.com", async () => ["::1"])).toBe(false);
    expect(await isPublicHost("example.com", async () => [])).toBe(false);
  });
});

describe("parseTarget", () => {
  it("accepts only absolute http(s) URLs", () => {
    expect(parseTarget("https://example.com/a.m3u8?x=1")?.href).toBe("https://example.com/a.m3u8?x=1");
    expect(parseTarget("http://example.com")?.hostname).toBe("example.com");
    for (const raw of [null, "", "/relative", "example.com/a", "file:///etc/passwd", "ftp://example.com/", "javascript:alert(1)", "data:text/plain,hi"]) {
      expect(parseTarget(raw)).toBeNull();
    }
  });
});

describe("fetchPublic", () => {
  const dns = async (host: string) => (host === "evil.example" ? ["10.0.0.5"] : ["93.184.216.34"]);
  const redirect = (location: string, status = 302) => new Response(null, { status, headers: { location } });
  const init = { headers: { "user-agent": "x" }, connectMs: 8_000, idleMs: 15_000 };

  it("fetches a public URL without following redirects itself", async () => {
    const doFetch = vi.fn(async () => new Response("ok"));
    const { response, url } = await fetchPublic(new URL("https://example.com/a"), init, dns, doFetch);
    expect(await response.text()).toBe("ok");
    expect(url.href).toBe("https://example.com/a");
    // The request is pinned to the addresses the guard checked (no second DNS lookup, no auto-redirect).
    expect(doFetch).toHaveBeenCalledWith(new URL("https://example.com/a"), init, ["93.184.216.34"]);
  });

  it("pins an IP literal to itself and a redirect hop to that hop's addresses", async () => {
    const hops = async (host: string) => (host === "b.example" ? ["1.1.1.1", "2606:4700::1111"] : ["93.184.216.34"]);
    const doFetch = vi.fn().mockResolvedValueOnce(redirect("https://b.example/x")).mockResolvedValueOnce(new Response("ok")).mockResolvedValueOnce(new Response("ok"));
    await fetchPublic(new URL("https://example.com/a"), init, hops, doFetch);
    await fetchPublic(new URL("http://[2606:4700::1111]/a"), init, hops, doFetch);
    expect(doFetch.mock.calls.map((call) => call[2])).toEqual([["93.184.216.34"], ["1.1.1.1", "2606:4700::1111"], ["2606:4700::1111"]]);
  });

  it("refuses a private target before any request", async () => {
    const doFetch = vi.fn();
    for (const target of ["http://127.0.0.1:3000/", "http://169.254.169.254/latest/meta-data/", "http://localhost/", "http://[::1]/", "http://evil.example/"]) {
      await expect(fetchPublic(new URL(target), init, dns, doFetch)).rejects.toBeInstanceOf(ProxyRefusal);
    }
    expect(doFetch).not.toHaveBeenCalled();
  });

  it("follows a redirect by hand and answers the final URL", async () => {
    const doFetch = vi.fn().mockResolvedValueOnce(redirect("/live/index.m3u8", 301)).mockResolvedValueOnce(new Response("#EXTM3U"));
    const { url } = await fetchPublic(new URL("https://example.com/a"), init, dns, doFetch);
    expect(url.href).toBe("https://example.com/live/index.m3u8");
    expect(doFetch).toHaveBeenCalledTimes(2);
    // Each hop is its own connection, with the same headers and the same connect and idle timeouts.
    expect(doFetch.mock.calls.map((call) => call[1])).toEqual([init, init]);
  });

  it.each(["http://127.0.0.1/admin", "http://169.254.169.254/", "http://evil.example/", "http://[::ffff:10.0.0.1]/", "file:///etc/passwd"])(
    "refuses a redirect to %s without requesting it",
    async (location) => {
      const doFetch = vi.fn().mockResolvedValueOnce(redirect(location));
      await expect(fetchPublic(new URL("https://example.com/a"), init, dns, doFetch)).rejects.toBeInstanceOf(ProxyRefusal);
      expect(doFetch).toHaveBeenCalledTimes(1);
    },
  );

  it(`gives up after ${MAX_REDIRECTS} redirects`, async () => {
    const doFetch = vi.fn(async () => redirect("https://example.com/again"));
    await expect(fetchPublic(new URL("https://example.com/a"), init, dns, doFetch)).rejects.toBeInstanceOf(ProxyRefusal);
    expect(doFetch).toHaveBeenCalledTimes(MAX_REDIRECTS + 1);
  });

  it("hands back a 3xx that names no location", async () => {
    const doFetch = vi.fn(async () => new Response(null, { status: 304 }));
    expect((await fetchPublic(new URL("https://example.com/a"), init, dns, doFetch)).response.status).toBe(304);
  });
});

describe("upstreamHeaders", () => {
  it("defaults the User-Agent to Tuner's and sends nothing else", () => {
    expect(upstreamHeaders(new URLSearchParams("url=https://example.com"), null)).toEqual({ "user-agent": DEFAULT_USER_AGENT });
    expect(DEFAULT_USER_AGENT).toBe("VLC/3.0.20 LibVLC/3.0.20");
  });

  it("passes the playlist's headers and the Range, stripped of CR and LF", () => {
    const params = new URLSearchParams({ ua: "Mozilla\r\nX-Evil: 1", ref: "https://ref.example/\nCookie: a=b", origin: "https://ref.example\r" });
    expect(upstreamHeaders(params, "bytes=0-99")).toEqual({
      "user-agent": "MozillaX-Evil: 1",
      referer: "https://ref.example/Cookie: a=b",
      origin: "https://ref.example",
      range: "bytes=0-99",
    });
  });
});

describe("responseHeaders", () => {
  it("passes the media headers through and drops cookies and everything else", () => {
    const headers = responseHeaders(
      new Headers({
        "content-type": "video/mp2t",
        "content-range": "bytes 0-99/1000",
        "accept-ranges": "bytes",
        "content-length": "100",
        "set-cookie": "session=1",
        "access-control-allow-origin": "*",
        location: "https://elsewhere.example/",
        "content-security-policy": "default-src *",
      }),
    );
    expect(Object.fromEntries(headers)).toEqual({
      "content-type": "video/mp2t",
      "content-range": "bytes 0-99/1000",
      "accept-ranges": "bytes",
      "content-length": "100",
      "content-security-policy": "sandbox; default-src 'none'",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
      "cross-origin-resource-policy": "same-origin",
      "referrer-policy": "no-referrer",
    });
  });

  it("drops the length of a body fetch already decoded", () => {
    const headers = responseHeaders(new Headers({ "content-length": "100", "content-encoding": "gzip" }));
    expect(headers.has("content-length")).toBe(false);
    expect(headers.has("content-encoding")).toBe(false);
  });
});

describe("rewriteHls", () => {
  const via = (url: string, extra = "") => `/api/tuner/proxy?url=${encodeURIComponent(url)}${extra}`;
  const ROOMY = 1e6; // a limit none of the small manifests here comes near

  it("rewrites a master playlist's variants and renditions against the final URL", () => {
    const master = [
      "#EXTM3U",
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",URI="audio/en.m3u8"',
      '#EXT-X-STREAM-INF:BANDWIDTH=800000,AUDIO="aud"',
      "low/index.m3u8",
      "#EXT-X-STREAM-INF:BANDWIDTH=2000000",
      "https://cdn.example/high/index.m3u8?token=a&b=c",
      "",
    ].join("\n");
    expect(rewriteHls(master, "https://origin.example/live/master.m3u8", ROOMY).split("\n")).toEqual([
      "#EXTM3U",
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",URI="${via("https://origin.example/live/audio/en.m3u8")}"`,
      '#EXT-X-STREAM-INF:BANDWIDTH=800000,AUDIO="aud"',
      via("https://origin.example/live/low/index.m3u8"),
      "#EXT-X-STREAM-INF:BANDWIDTH=2000000",
      via("https://cdn.example/high/index.m3u8?token=a&b=c"),
      "",
    ]);
  });

  it("rewrites a media playlist's segments, key and map, carrying the header params", () => {
    const params = new URLSearchParams({ url: "ignored", ua: "My Player/1.0", ref: "https://ref.example/" });
    const extra = extraQuery(params);
    expect(extra).toBe("&ua=My%20Player%2F1.0&ref=https%3A%2F%2Fref.example%2F");
    const media = [
      "#EXTM3U",
      "#EXT-X-TARGETDURATION:6",
      '#EXT-X-KEY:METHOD=AES-128,URI="/keys/1.key",IV=0x1',
      '#EXT-X-MAP:URI="init.mp4"',
      "#EXTINF:6.0,",
      "seg-1.ts\r",
      "#EXTINF:6.0,",
      "../other/seg-2.ts",
      "#EXT-X-ENDLIST",
    ].join("\n");
    expect(rewriteHls(media, "http://origin.example/live/low/index.m3u8", ROOMY, extra).split("\n")).toEqual([
      "#EXTM3U",
      "#EXT-X-TARGETDURATION:6",
      `#EXT-X-KEY:METHOD=AES-128,URI="${via("http://origin.example/keys/1.key", extra)}",IV=0x1`,
      `#EXT-X-MAP:URI="${via("http://origin.example/live/low/init.mp4", extra)}"`,
      "#EXTINF:6.0,",
      via("http://origin.example/live/low/seg-1.ts", extra),
      "#EXTINF:6.0,",
      via("http://origin.example/live/other/seg-2.ts", extra),
      "#EXT-X-ENDLIST",
    ]);
  });

  // The rewrite multiplies: every URI comes back as a relay URL carrying the visitor's own header params.
  describe("the limit on what it writes", () => {
    const BASE = "http://origin.example/live/index.m3u8";
    const tooLarge = { name: "RangeError", code: "TUNER_MANIFEST_TOO_LARGE", message: "rewritten manifest too large" };
    const outcome = (text: string, limit: number, extra = "") => {
      try {
        return Buffer.byteLength(rewriteHls(text, BASE, limit, extra));
      } catch (error) {
        const { name, code, message } = error as Error & { code?: string };
        return { name, code, message };
      }
    };

    it("counts the answer in bytes, never under: the text, plus every URI it writes", () => {
      const text = ["#EXTM3U", "#EXTINF:6,Ünïcödé – 名前", "seg-1.ts", '#EXT-X-MAP:URI="init.mp4"', ""].join("\n");
      const extra = "&ua=Player";
      const counted =
        Buffer.byteLength(text) + via("http://origin.example/live/seg-1.ts", extra).length + via("http://origin.example/live/init.mp4", extra).length;
      const written = outcome(text, counted, extra);
      expect(written).toBeLessThanOrEqual(counted);
      expect(written).toBeGreaterThan(counted - "seg-1.ts".length - "init.mp4".length - 1); // only the replaced URIs are counted twice
      expect(outcome(text, counted - 1, extra)).toEqual(tooLarge);
    });

    // How many URIs it had written when it stopped: each one is encoded once.
    const urisWritten = (text: string, limit: number, extra = "") => {
      const encode = vi.spyOn(globalThis, "encodeURIComponent");
      try {
        expect(outcome(text, limit, extra)).toEqual(tooLarge);
        return encode.mock.calls.length;
      } finally {
        encode.mockRestore();
      }
    };

    it("gives up on a manifest of short lines under a long header param, long before it has written it all", () => {
      const text = "#EXT-X-VERSION:3\n" + "a\n".repeat(200_000); // 400 KB that would come to 200 MiB
      const extra = extraQuery(new URLSearchParams({ ua: "u".repeat(1000) }));
      expect(urisWritten(text, 1024 * 1024, extra)).toBeLessThan(1_000); // of two hundred thousand
    });

    it("gives up inside one line that holds thousands of URI attributes, not once the line is built", () => {
      const text = `#EXT-X-MEDIA:${'URI="a",'.repeat(50_000)}`; // one line, 400 KB
      expect(urisWritten(text, 1024 * 1024)).toBeLessThan(15_000); // of fifty thousand
      expect(outcome(text, 64 * 1024 * 1024)).toBeGreaterThan(1024 * 1024); // and it is the limit that stopped it
    });

    it("refuses a text that is already over the limit, with nothing to rewrite in it", () => {
      expect(outcome("#EXTM3U\n#EXT-X-ENDLIST\n", 10)).toEqual(tooLarge);
    });
  });
});

describe("isHlsManifest", () => {
  it("goes by content type or the final path", () => {
    expect(isHlsManifest("application/vnd.apple.mpegurl", new URL("https://example.com/play"))).toBe(true);
    expect(isHlsManifest("audio/x-MPEGURL", new URL("https://example.com/play"))).toBe(true);
    expect(isHlsManifest("text/plain", new URL("https://example.com/a/index.M3U8?x=1"))).toBe(true);
    expect(isHlsManifest("video/mp2t", new URL("https://example.com/seg.ts?name=a.m3u8"))).toBe(false);
  });
});
