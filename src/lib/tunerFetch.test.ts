// @vitest-environment node
import http from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pinnedFetch } from "./tunerFetch";

// A real server on loopback, reached under a name that does not exist: only the pin can get there.
let server: http.Server;
let base: string;
const seen: http.IncomingHttpHeaders[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    seen.push(req.headers);
    if (req.url === "/gzip") return res.writeHead(200, { "content-encoding": "gzip", "content-type": "audio/x-mpegurl" }).end(gzipSync("#EXTM3U\n"));
    if (req.url === "/moved") return res.writeHead(302, { location: "http://10.0.0.1/", "set-cookie": ["a=b", "c=d"] }).end();
    if (req.url === "/empty") return res.writeHead(204).end();
    if (req.url === "/endless") {
      res.writeHead(200);
      const timer = setInterval(() => res.write("x".repeat(1024)), 5);
      return res.on("close", () => clearInterval(timer));
    }
    res.writeHead(206, { "content-type": "video/mp2t", "content-range": "bytes 0-2/10" }).end("abc");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://relay-pin.invalid:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((done) => server.close(done)));

const init = { headers: { "user-agent": "Player", range: "bytes=0-2" } };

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
});
