// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockLease } = vi.hoisted(() => ({ mockLease: vi.fn() }));
vi.mock("@/lib/authTokens", () => ({ allowTunerLease: mockLease }));

import { TUNER_LIMITS, allowTunerRequest, capStream, readUpTo, resetTunerLimits, spendTunerBytes, takeTunerSlot, tunerInFlight } from "./tunerLimits";
import { extraQuery, rewriteHls } from "./tunerProxy";

const T0 = 1_700_000_000_000;
const bytes = (...sizes: number[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const size of sizes) controller.enqueue(new Uint8Array(size).fill(65));
      controller.close();
    },
  });
const drain = async (stream: ReadableStream<Uint8Array>) => Buffer.from(await new Response(stream).arrayBuffer()).length;

beforeEach(() => {
  resetTunerLimits();
  mockLease.mockReset().mockResolvedValue(true);
});

describe("TUNER_LIMITS", () => {
  it("sustains two HLS streams with separate audio at 2 s segments, and the lease outruns one instance", () => {
    expect(TUNER_LIMITS.perSecond).toBeGreaterThanOrEqual(2 * 2);
    expect(TUNER_LIMITS.burst % TUNER_LIMITS.lease).toBe(0);
    expect(TUNER_LIMITS.manifestBytes).toBeLessThan(TUNER_LIMITS.rewrittenBytes);
    expect(TUNER_LIMITS.rewrittenBytes).toBeLessThan(TUNER_LIMITS.responseBytes);
    expect(TUNER_LIMITS.responseBytes).toBeLessThan(TUNER_LIMITS.byteBurst);
  });

  // The honest manifest that grows the most when rewritten: short relative segment names under a long
  // playlist URL, from a playlist that names a browser's User-Agent, a Referer and an Origin.
  it("lets a day of 6 s segments through the rewrite, whose answer is several times the manifest", () => {
    const base = `https://cdn.example/${"p".repeat(360)}/index.m3u8?token=${"t".repeat(20)}`; // about 400 characters
    const extra = extraQuery(
      new URLSearchParams({
        ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        ref: "https://player.example/watch/a-rather-long-title-of-a-film",
        origin: "https://player.example",
      }),
    );
    const segments = Array.from({ length: (24 * 3600) / 6 }, (_, i) => `#EXTINF:6.000,\nseg-${i}.ts`);
    const day = ["#EXTM3U", "#EXT-X-TARGETDURATION:6", ...segments, "#EXT-X-ENDLIST", ""].join("\n");
    expect(Buffer.byteLength(day)).toBeLessThan(TUNER_LIMITS.manifestBytes);
    const written = Buffer.byteLength(rewriteHls(day, base, TUNER_LIMITS.rewrittenBytes, extra));
    expect(written).toBeGreaterThan(TUNER_LIMITS.manifestBytes * 4);
    expect(written).toBeLessThan(TUNER_LIMITS.rewrittenBytes);
  });

  it("leaves room in flight for two streams with separate audio, their playlists and a little more", () => {
    const perStream = 2 * 2; // a segment and a playlist reload, for the video and for the audio rendition
    expect(TUNER_LIMITS.inFlight).toBeGreaterThan(2 * perStream);
    expect(TUNER_LIMITS.inFlight).toBeLessThanOrEqual(3 * perStream);
  });

  // Tuner asks for every channel logo on screen at once, through the relay, to tint its tile.
  it("keeps the slots of two streams out of reach of image requests, and leaves images some", () => {
    const perStream = 2 * 2;
    expect(TUNER_LIMITS.inFlightImages).toBeGreaterThan(0);
    expect(TUNER_LIMITS.inFlight - TUNER_LIMITS.inFlightImages).toBeGreaterThanOrEqual(2 * perStream);
  });

  it("gives up on a connection before hls.js gives up on a first byte (10 s), and on silence a little later", () => {
    expect(TUNER_LIMITS.connectMs).toBeLessThan(10_000);
    expect(TUNER_LIMITS.idleMs).toBeGreaterThan(TUNER_LIMITS.connectMs);
    expect(TUNER_LIMITS.idleMs).toBeGreaterThan(2 * 6_000); // two 6 s live segments
  });
});

describe("allowTunerRequest", () => {
  it("lets a burst through, then one request per refill interval", async () => {
    for (let i = 0; i < TUNER_LIMITS.burst; i++) expect(await allowTunerRequest("u", T0)).toBe(0);
    expect(await allowTunerRequest("u", T0)).toBe(1);
    expect(await allowTunerRequest("u", T0 + 1000 / TUNER_LIMITS.perSecond)).toBe(0);
    expect(await allowTunerRequest("u", T0 + 1000 / TUNER_LIMITS.perSecond)).toBe(1);
    // An idle hour never gives more than the burst.
    const later = T0 + 3_600_000;
    for (let i = 0; i < TUNER_LIMITS.burst; i++) expect(await allowTunerRequest("u", later)).toBe(0);
    expect(await allowTunerRequest("u", later)).toBeGreaterThan(0);
  });

  it("keeps users apart", async () => {
    for (let i = 0; i < TUNER_LIMITS.burst; i++) await allowTunerRequest("a", T0);
    expect(await allowTunerRequest("a", T0)).toBe(1);
    expect(await allowTunerRequest("b", T0)).toBe(0);
  });

  it("buys one lease per `lease` requests, shared by parallel requests", async () => {
    await Promise.all(Array.from({ length: TUNER_LIMITS.lease }, () => allowTunerRequest("u", T0)));
    expect(mockLease).toHaveBeenCalledTimes(1);
    expect(await allowTunerRequest("u", T0)).toBe(0);
    expect(mockLease).toHaveBeenCalledTimes(2);
    expect(mockLease).toHaveBeenLastCalledWith("u");
  });

  it("admits only `lease` requests per purchase when more arrive at once", async () => {
    const answers = await Promise.all(Array.from({ length: 50 }, () => allowTunerRequest("u", T0)));
    expect(answers.every((wait) => wait === 0)).toBe(true);
    expect(mockLease).toHaveBeenCalledTimes(Math.ceil(50 / TUNER_LIMITS.lease));
  });

  it("refuses the requests a refused purchase would have covered", async () => {
    mockLease.mockResolvedValueOnce(true).mockResolvedValue(false);
    const answers = await Promise.all(Array.from({ length: 50 }, () => allowTunerRequest("u", T0)));
    expect(answers.filter((wait) => wait === 0)).toHaveLength(TUNER_LIMITS.lease);
    expect(answers.filter((wait) => wait === TUNER_LIMITS.blockSeconds)).toHaveLength(50 - TUNER_LIMITS.lease);
    expect(mockLease).toHaveBeenCalledTimes(2);
  });

  it("remembers a refused lease for blockSeconds without asking again, then asks", async () => {
    mockLease.mockResolvedValue(false);
    const now = Date.now();
    expect(await allowTunerRequest("u", now)).toBe(TUNER_LIMITS.blockSeconds);
    expect(await allowTunerRequest("u", now + 1000)).toBeGreaterThan(TUNER_LIMITS.blockSeconds - 2);
    expect(mockLease).toHaveBeenCalledTimes(1);
    mockLease.mockResolvedValue(true);
    expect(await allowTunerRequest("u", now + (TUNER_LIMITS.blockSeconds + 1) * 1000)).toBe(0);
    expect(mockLease).toHaveBeenCalledTimes(2);
  });

  it("throws when the lease cannot be bought, and buys again on the next request", async () => {
    mockLease.mockRejectedValueOnce(new Error("db down"));
    await expect(allowTunerRequest("u", T0)).rejects.toThrow("db down");
    expect(await allowTunerRequest("u", T0)).toBe(0);
  });

  it("refuses once the byte budget is spent and says when enough has come back", async () => {
    expect(await allowTunerRequest("u", T0)).toBe(0);
    expect(spendTunerBytes("u", TUNER_LIMITS.byteBurst - 1)).toBe(true);
    expect(spendTunerBytes("u", 1 + TUNER_LIMITS.bytesPerHour / 60)).toBe(false); // a minute's worth over
    const wait = await allowTunerRequest("u", T0);
    expect(wait).toBeGreaterThanOrEqual(60);
    expect(wait).toBeLessThanOrEqual(62);
    expect(await allowTunerRequest("u", T0 + wait * 1000)).toBe(0);
  });

  it("does not track bytes for a user it has not seen", () => {
    expect(spendTunerBytes("nobody", 1e12)).toBe(true);
  });
});

describe("takeTunerSlot", () => {
  const takeAll = (userId: string) => Array.from({ length: TUNER_LIMITS.inFlight }, () => takeTunerSlot(userId)!);

  it("hands out `inFlight` slots a user, then none until one is given back", () => {
    const slots = takeAll("u");
    expect(slots.every((release) => typeof release === "function")).toBe(true);
    expect(tunerInFlight("u")).toBe(TUNER_LIMITS.inFlight);
    expect(takeTunerSlot("u")).toBeNull();
    expect(tunerInFlight("u")).toBe(TUNER_LIMITS.inFlight); // a refusal takes nothing
    slots[3]();
    expect(tunerInFlight("u")).toBe(TUNER_LIMITS.inFlight - 1);
    expect(takeTunerSlot("u")).not.toBeNull();
    expect(takeTunerSlot("u")).toBeNull();
  });

  it("keeps users apart", () => {
    takeAll("a");
    expect(takeTunerSlot("a")).toBeNull();
    expect(takeTunerSlot("b")).not.toBeNull();
    expect(tunerInFlight("b")).toBe(1);
  });

  it("lets a request with a lower ceiling in only while fewer than that many are in flight, whoever holds them", () => {
    const ceiling = TUNER_LIMITS.inFlightImages;
    const low = Array.from({ length: ceiling }, () => takeTunerSlot("u", ceiling)!);
    expect(low.every((release) => typeof release === "function")).toBe(true);
    expect(takeTunerSlot("u", ceiling)).toBeNull();
    expect(tunerInFlight("u")).toBe(ceiling); // a refusal takes nothing
    // Everything above the ceiling is still there for the others, up to the cap.
    const others = Array.from({ length: TUNER_LIMITS.inFlight - ceiling }, () => takeTunerSlot("u"));
    expect(others.every((release) => typeof release === "function")).toBe(true);
    expect(takeTunerSlot("u")).toBeNull();
    // The ceiling counts every request in flight, not only those that came in under it.
    low.forEach((release) => release());
    expect(tunerInFlight("u")).toBe(TUNER_LIMITS.inFlight - ceiling);
    expect(takeTunerSlot("u", ceiling)).toBeNull();
    others.slice(ceiling - 1).forEach((release) => release!());
    expect(tunerInFlight("u")).toBe(ceiling - 1);
    expect(takeTunerSlot("u", ceiling)).not.toBeNull();
    expect(takeTunerSlot("u", ceiling)).toBeNull();
  });

  it("gives a slot back once, however many times its release is called", () => {
    const [first, second] = takeAll("u");
    first();
    first();
    first();
    expect(tunerInFlight("u")).toBe(TUNER_LIMITS.inFlight - 1);
    second();
    expect(tunerInFlight("u")).toBe(TUNER_LIMITS.inFlight - 2);
  });

  it("forgets a user whose slots have all come back, and a late release cannot touch slots taken since", () => {
    const stale = takeTunerSlot("u")!;
    resetTunerLimits(); // stands in for anything that drops the entry while a release is still out
    const fresh = takeAll("u");
    stale();
    expect(tunerInFlight("u")).toBe(TUNER_LIMITS.inFlight);
    fresh.forEach((release) => release());
    expect(tunerInFlight("u")).toBe(0);
    expect(takeTunerSlot("u")).not.toBeNull();
  });
});

describe("capStream", () => {
  // `onEnd` is what gives the relay's slot back: once, on every way the upstream body can be over.
  it("tells when the body is over: read to its end", async () => {
    const onEnd = vi.fn();
    const stream = capStream(bytes(4, 6), "u", 10, onEnd);
    expect(await drain(stream)).toBe(10);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("tells when the body is over: the upstream failed", async () => {
    const onEnd = vi.fn();
    let fail!: (error: Error) => void;
    const source = new ReadableStream<Uint8Array>({ start: (c) => void (fail = (error) => c.error(error)) });
    const reader = capStream(source, "u", 10, onEnd).getReader();
    const read = reader.read();
    expect(onEnd).not.toHaveBeenCalled();
    fail(new Error("reset"));
    await expect(read).rejects.toThrow("reset");
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  // What the idle timer does to a body that was returned and then never read: `pinnedFetch` fails it.
  it("tells when the body is over: the upstream failed with nobody reading", async () => {
    const onEnd = vi.fn();
    let fail!: (error: Error) => void;
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(4));
        fail = (error) => controller.error(error);
      },
    });
    capStream(source, "u", 10, onEnd);
    // The stream takes one chunk ahead of its reader and then waits for it: from here nothing reads the source.
    await new Promise((done) => setTimeout(done, 10));
    expect(onEnd).not.toHaveBeenCalled();
    fail(new Error("idle"));
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
  });

  it("tells when the body is over: cut at the cap, and cancelled by the client", async () => {
    const cut = vi.fn();
    const endless = () => new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(4)) });
    await expect(drain(capStream(endless(), "u", 10, cut))).rejects.toThrow("tuner relay byte cap");
    expect(cut).toHaveBeenCalledTimes(1);

    const gone = vi.fn();
    const stream = capStream(endless(), "u", 10, gone);
    expect(gone).not.toHaveBeenCalled();
    await stream.cancel("gone");
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("passes a body within the cap and charges it to the budget", async () => {
    await allowTunerRequest("u", T0);
    expect(await drain(capStream(bytes(4, 6), "u", 10))).toBe(10);
    expect(spendTunerBytes("u", TUNER_LIMITS.byteBurst - 10)).toBe(false);
  });

  it("errors past the cap and cancels the source", async () => {
    const cancel = vi.fn();
    const source = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(4)), cancel });
    const reader = capStream(source, "u", 10).getReader();
    expect((await reader.read()).value).toHaveLength(4);
    expect((await reader.read()).value).toHaveLength(4);
    await expect(reader.read()).rejects.toThrow("tuner relay byte cap");
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("errors when the user's budget runs out mid-stream", async () => {
    await allowTunerRequest("u", T0);
    spendTunerBytes("u", TUNER_LIMITS.byteBurst - 5);
    await expect(drain(capStream(bytes(4, 4), "u"))).rejects.toThrow("tuner relay byte cap");
  });

  it("cancels the source when the client goes away", async () => {
    const cancel = vi.fn();
    await capStream(new ReadableStream<Uint8Array>({ cancel }), "u").cancel("gone");
    expect(cancel).toHaveBeenCalledWith("gone");
  });
});

describe("readUpTo", () => {
  it("answers the text of a body that fits, without its BOM", async () => {
    const body = new Response("\uFEFF#EXTM3U\nségment.ts\n").body!;
    expect(await readUpTo(body, 100)).toEqual({ text: "#EXTM3U\nségment.ts\n" });
  });

  it("hands back the whole body as a stream once it is over the cap", async () => {
    const read = await readUpTo(bytes(6, 6, 6), 8);
    expect("rest" in read && (await drain(read.rest))).toBe(18);
  });
});
