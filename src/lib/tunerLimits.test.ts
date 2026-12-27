// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockLease } = vi.hoisted(() => ({ mockLease: vi.fn() }));
vi.mock("@/lib/authTokens", () => ({ allowTunerLease: mockLease }));

import { TUNER_LIMITS, allowTunerRequest, capStream, readUpTo, resetTunerLimits, spendTunerBytes } from "./tunerLimits";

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
    expect(TUNER_LIMITS.manifestBytes).toBeLessThan(TUNER_LIMITS.responseBytes);
    expect(TUNER_LIMITS.responseBytes).toBeLessThan(TUNER_LIMITS.byteBurst);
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

describe("capStream", () => {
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
