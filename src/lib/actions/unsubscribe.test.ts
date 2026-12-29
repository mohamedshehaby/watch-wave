import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ db: { userPreferences: { updateMany: vi.fn() } } }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: m.db }));

import { unsubscribeSignature } from "@/lib/unsubscribeLink";
import { unsubscribeNewEpisodes } from "./unsubscribe";

const USER = "cku1p2x3y0000abcd1234efgh";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXTAUTH_SECRET", "test-secret");
  m.db.userPreferences.updateMany.mockResolvedValue({ count: 1 });
});
afterEach(() => vi.unstubAllEnvs());

describe("unsubscribeNewEpisodes", () => {
  it("turns the email off for the user the signed link names, and nothing else", async () => {
    const answer = await unsubscribeNewEpisodes({}, form({ u: USER, s: unsubscribeSignature(USER)! }));
    expect(answer).toEqual({ status: "done" });
    expect(m.db.userPreferences.updateMany).toHaveBeenCalledTimes(1);
    expect(m.db.userPreferences.updateMany).toHaveBeenCalledWith({
      where: { userId: USER, emailNewEpisodes: true },
      data: { emailNewEpisodes: false },
    });
  });

  it("answers done for a valid link whatever the row was: already off, or no row at all", async () => {
    m.db.userPreferences.updateMany.mockResolvedValue({ count: 0 });
    expect(await unsubscribeNewEpisodes({}, form({ u: USER, s: unsubscribeSignature(USER)! }))).toEqual({ status: "done" });
  });

  it.each([
    ["another user's signature", { u: "cku1p2x3y0000abcd1234efgi", s: "" }],
    ["no signature", { u: USER }],
    ["no user id", { s: "A".repeat(43) }],
    ["a made-up signature", { u: USER, s: "A".repeat(43) }],
    ["nothing", {}],
  ])("writes nothing for %s", async (_name, fields: Record<string, string>) => {
    if (fields.s === "") fields.s = unsubscribeSignature(USER)!;
    expect(await unsubscribeNewEpisodes({}, form(fields))).toEqual({ status: "invalid" });
    expect(m.db.userPreferences.updateMany).not.toHaveBeenCalled();
  });

  it("writes nothing when the server has no secret to check the signature with", async () => {
    const signature = unsubscribeSignature(USER)!;
    vi.stubEnv("NEXTAUTH_SECRET", "");
    expect(await unsubscribeNewEpisodes({}, form({ u: USER, s: signature }))).toEqual({ status: "invalid" });
    expect(m.db.userPreferences.updateMany).not.toHaveBeenCalled();
  });

  it("answers failed, and logs neither the id nor the signature, when the write fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const signature = unsubscribeSignature(USER)!;
    m.db.userPreferences.updateMany.mockRejectedValue(Object.assign(new Error(`where userId = ${USER}`), { code: "P1001" }));
    expect(await unsubscribeNewEpisodes({}, form({ u: USER, s: signature }))).toEqual({ status: "failed" });
    expect(err).toHaveBeenCalledWith("unsubscribe failed", { name: "Error", code: "P1001" });
    expect(JSON.stringify(err.mock.calls)).not.toContain(USER);
    expect(JSON.stringify(err.mock.calls)).not.toContain(signature);
    err.mockRestore();
  });
});
