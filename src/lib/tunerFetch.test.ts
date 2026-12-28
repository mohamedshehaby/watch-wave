// @vitest-environment node
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { deflateSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// `capStream` is from the limits module, whose lease is bought in the database: not in these tests.
vi.mock("@/lib/authTokens", () => ({ allowTunerLease: vi.fn() }));

import { pinnedFetch, type PinnedInit } from "./tunerFetch";
import { capStream } from "./tunerLimits";

// A real server on loopback, reached under a name that does not exist: only the pin can get there.
let server: http.Server;
let base: string;
const seen: http.IncomingHttpHeaders[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    seen.push(req.headers);
    if (req.url === "/gzip") return res.writeHead(200, { "content-encoding": "gzip", "content-type": "audio/x-mpegurl" }).end(gzipSync("#EXTM3U\n"));
    if (req.url === "/gzip-empty") return res.writeHead(200, { "content-encoding": "gzip", "content-length": "0" }).end();
    if (req.url === "/gzip-empty-chunked") return res.writeHead(200, { "content-encoding": "gzip" }).end();
    if (req.url === "/stacked") return res.writeHead(200, { "content-encoding": "deflate, GZIP" }).end(gzipSync(deflateSync("hello")));
    if (req.url === "/unknown") return res.writeHead(200, { "content-encoding": "gzip, zstd" }).end("????");
    if (req.url === "/many") return res.writeHead(200, { "content-encoding": Array(6).fill("gzip").join(",") }).end("????");
    if (req.url === "/moved") return res.writeHead(302, { location: "http://10.0.0.1/", "set-cookie": ["a=b", "c=d"] }).end();
    if (req.url === "/empty") return res.writeHead(204).end();
    if (req.url === "/endless" || req.url === "/flood") {
      res.writeHead(200);
      const timer = setInterval(() => res.write("x".repeat(req.url === "/flood" ? 256 * 1024 : 1024)), 5);
      return res.on("close", () => clearInterval(timer));
    }
    if (req.url?.startsWith("/silent")) return; // accepts the request and never answers
    if (req.url === "/stall") return void res.writeHead(200).write("abc"); // headers, three bytes, then nothing
    if (req.url === "/late") return void setTimeout(() => res.writeHead(200).end("late"), 150);
    res.writeHead(206, { "content-type": "video/mp2t", "content-range": "bytes 0-2/10" }).end("abc");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://relay-pin.invalid:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((done) => server.close(done)));

// Timeouts no test here should reach; the timeout tests pass their own.
const init = { headers: { "user-agent": "Player", range: "bytes=0-2" }, connectMs: 5_000, idleMs: 5_000 };

describe("pinnedFetch", () => {
  it("connects to the pinned address, whatever the name resolves to, and keeps the Host", async () => {
    const res = await pinnedFetch(new URL(`${base}/seg.ts`), init, ["127.0.0.1"]);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-2/10");
    expect(await res.text()).toBe("abc");
    expect(seen.at(-1)).toMatchObject({ host: new URL(base).host, "user-agent": "Player", range: "bytes=0-2" });
    expect(seen.at(-1)).not.toHaveProperty("cookie");
  });

  it("fails rather than resolve the name itself", async () => {
    await expect(pinnedFetch(new URL(`${base}/seg.ts`), init, [])).rejects.toThrow("no pinned address");
  });

  it("does not follow a redirect and drops repeated headers such as set-cookie", async () => {
    const res = await pinnedFetch(new URL(`${base}/moved`), init, ["127.0.0.1"]);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://10.0.0.1/");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("decodes a compressed body and keeps the content-encoding header, as fetch did", async () => {
    const res = await pinnedFetch(new URL(`${base}/gzip`), init, ["127.0.0.1"]);
    expect(res.headers.get("content-encoding")).toBe("gzip");
    expect(await res.text()).toBe("#EXTM3U\n");
  });

  it("reads an empty compressed body as empty, as fetch did", async () => {
    for (const path of ["/gzip-empty", "/gzip-empty-chunked"]) {
      const res = await pinnedFetch(new URL(`${base}${path}`), init, ["127.0.0.1"]);
      expect(await res.text()).toBe("");
    }
  });

  it("takes stacked encodings off in reverse order", async () => {
    const res = await pinnedFetch(new URL(`${base}/stacked`), init, ["127.0.0.1"]);
    expect(await res.text()).toBe("hello");
  });

  it("fails on an encoding it cannot decode, or too many of them, rather than relay encoded bytes", async () => {
    const connections = () => new Promise<number>((done) => server.getConnections((_, count) => done(count)));
    for (const path of ["/unknown", "/many"]) {
      await expect(pinnedFetch(new URL(`${base}${path}`), init, ["127.0.0.1"])).rejects.toThrow("unsupported content-encoding");
    }
    await expect.poll(connections).toBe(0);
  });

  it("answers a bodiless status with no body", async () => {
    const res = await pinnedFetch(new URL(`${base}/empty`), init, ["127.0.0.1"]);
    expect(res.status).toBe(204);
    expect(res.body).toBeNull();
  });

  it("closes the upstream connection when the body is cancelled or the request aborted", async () => {
    const connections = () => new Promise<number>((done) => server.getConnections((_, count) => done(count)));
    const res = await pinnedFetch(new URL(`${base}/endless`), init, ["127.0.0.1"]);
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    await expect.poll(connections).toBe(0);

    const abort = new AbortController();
    const second = await pinnedFetch(new URL(`${base}/endless`), { ...init, signal: abort.signal }, ["127.0.0.1"]);
    abort.abort();
    await expect(second.text()).rejects.toThrow();
    await expect.poll(connections).toBe(0);
  });

  it("fails at once, without a request, when the caller has already gone", async () => {
    const before = seen.length;
    await expect(pinnedFetch(new URL(`${base}/seg.ts`), { ...init, signal: AbortSignal.abort() }, ["127.0.0.1"])).rejects.toThrow();
    expect(seen).toHaveLength(before);
  });
});

describe("pinnedFetch timeouts", () => {
  const connections = (of: net.Server = server) => new Promise<number>((done) => of.getConnections((_, count) => done(count)));
  const failure = (path: string, timeouts: { connectMs?: number; idleMs?: number }, origin = base) =>
    pinnedFetch(new URL(`${origin}${path}`), { ...init, ...timeouts }, ["127.0.0.1"]).then(
      () => null,
      (error: Error & { code?: string }) => ({ name: error.name, code: error.code, message: error.message }),
    );

  it("gives up on a connection that never comes up (a TLS handshake nobody answers) and closes it", async () => {
    // TCP connects at once on loopback; the server reads and says nothing, so the handshake never completes.
    const mute = net.createServer((socket) => socket.on("error", () => {}).resume());
    await new Promise<void>((done) => mute.listen(0, "127.0.0.1", done));
    try {
      const origin = `https://relay-pin.invalid:${(mute.address() as AddressInfo).port}`;
      expect(await failure("/a?password=p", { connectMs: 60 }, origin)).toEqual({ name: "TimeoutError", code: "TUNER_CONNECT_TIMEOUT", message: "upstream timed out" });
      await expect.poll(() => connections(mute)).toBe(0);
    } finally {
      await new Promise((done) => mute.close(done));
    }
  });

  it("counts the connect timeout to the connection only, not to the answer", async () => {
    const res = await pinnedFetch(new URL(`${base}/late`), { ...init, connectMs: 60 }, ["127.0.0.1"]);
    expect(await res.text()).toBe("late");
  });

  it("gives up on an upstream that accepts the request and then says nothing, and closes the connection", async () => {
    expect(await failure("/silent?password=p", { idleMs: 60 })).toEqual({ name: "TimeoutError", code: "TUNER_IDLE_TIMEOUT", message: "upstream timed out" });
    await expect.poll(connections).toBe(0);
  });

  // Node closes a connection whose answer is `101 Switching Protocols` when nobody listens for the upgrade,
  // and tells the request nothing but `close`: no response, no error, and no timeout once the socket is gone.
  it("fails at once when the upstream switches protocols instead of answering, and closes the connection", async () => {
    const upgrading = net.createServer((socket) =>
      socket.on("error", () => {}).once("data", () => socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n")),
    );
    await new Promise<void>((done) => upgrading.listen(0, "127.0.0.1", done));
    try {
      const origin = `http://relay-pin.invalid:${(upgrading.address() as AddressInfo).port}`;
      const pending = new Promise<string>((done) => setTimeout(() => done("still pending"), 1_000));
      expect(await Promise.race([failure("/a?password=p", {}, origin), pending])).toEqual({ name: "Error", code: "TUNER_NO_RESPONSE", message: "upstream closed without a response" });
      await expect.poll(() => connections(upgrading)).toBe(0);
    } finally {
      await new Promise((done) => upgrading.close(done));
    }
  });

  it("cuts a body that stalls, and closes the connection", async () => {
    const res = await pinnedFetch(new URL(`${base}/stall`), { ...init, idleMs: 60 }, ["127.0.0.1"]);
    await expect(res.text()).rejects.toThrow();
    await expect.poll(connections).toBe(0);
  });

  it("leaves a body alone while bytes keep coming, however long it lasts", async () => {
    const res = await pinnedFetch(new URL(`${base}/endless`), { ...init, idleMs: 60 }, ["127.0.0.1"]);
    const reader = res.body!.getReader();
    for (const until = Date.now() + 300; Date.now() < until; ) expect((await reader.read()).done).toBe(false);
    await reader.cancel();
    await expect.poll(connections).toBe(0);
  });

  it("ends a body nobody is reading, so a dropped response cannot hold its connection", async () => {
    const res = await pinnedFetch(new URL(`${base}/flood`), { ...init, idleMs: 60 }, ["127.0.0.1"]);
    await expect.poll(connections, { timeout: 5_000 }).toBe(0);
    await expect(res.text()).rejects.toThrow();
  });
});

// The relay's slot comes back when `capStream` reports that the upstream body is over. Its own tests feed
// it hand-made streams; these feed it what the relay does: the transport's bodies, a socket and a decoder.
describe("a pinnedFetch body under capStream", () => {
  const relayed = async (path: string, extra: Partial<PinnedInit> = {}) => {
    const onEnd = vi.fn();
    const res = await pinnedFetch(new URL(`${base}${path}`), { ...init, ...extra }, ["127.0.0.1"]);
    return { onEnd, body: capStream(res.body!, "nobody", 1e9, onEnd) };
  };
  const once = (onEnd: () => void) => vi.waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1), { timeout: 4_000 });

  it("reports the end of a body read to its end, plain or decoded", async () => {
    for (const path of ["/seg.ts", "/gzip"]) {
      const { onEnd, body } = await relayed(path);
      await new Response(body).arrayBuffer();
      await once(onEnd);
    }
  });

  it("reports the end of a body nobody reads, once the idle timer has ended it", async () => {
    for (const path of ["/flood", "/stall"]) {
      const { onEnd } = await relayed(path, { idleMs: 150 });
      expect(onEnd).not.toHaveBeenCalled();
      await once(onEnd);
    }
  });

  it("reports the end of a body whose client went away while nothing was reading it", async () => {
    const gone = new AbortController();
    const { onEnd } = await relayed("/endless", { signal: gone.signal });
    await new Promise((done) => setTimeout(done, 50)); // the stream has taken its one chunk ahead and waits
    expect(onEnd).not.toHaveBeenCalled();
    gone.abort();
    await once(onEnd);
  });
});
