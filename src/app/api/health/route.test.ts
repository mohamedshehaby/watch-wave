import { beforeEach, describe, expect, it, vi } from "vitest";

const queryRaw = vi.fn();
vi.mock("@/lib/db", () => ({ default: { $queryRaw: (...args: unknown[]) => queryRaw(...args) } }));

import { GET } from "./route";

describe("GET /api/health", () => {
  beforeEach(() => {
    queryRaw.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("answers 200 when the database responds", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 503 without the error text when the database is unreachable", async () => {
    queryRaw.mockRejectedValue(Object.assign(new Error("postgres://user:secret@host/db refused"), { code: "P1001" }));
    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.text();
    expect(body).not.toContain("secret");
    expect(JSON.parse(body)).toEqual({ ok: false, db: "down" });
  });
});
