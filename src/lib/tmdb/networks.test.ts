import { afterEach, describe, expect, it, vi } from "vitest";
import networkFixture from "./__fixtures__/network-213.json";
import { getNetwork, mapNetwork } from "@/lib/tmdb/networks";
import type { RawNetwork } from "@/lib/tmdb/types.raw";

const rawNetwork = networkFixture as RawNetwork;

afterEach(() => vi.unstubAllGlobals());

describe("mapNetwork", () => {
  it("keeps id, name and logo path and drops the fields no view uses", () => {
    expect(mapNetwork(rawNetwork)).toEqual({
      id: rawNetwork.id, name: rawNetwork.name, logoPath: rawNetwork.logo_path,
    });
  });

  it("keeps a null logo path as null so the row can fall back to the name", () => {
    expect(mapNetwork({ ...rawNetwork, logo_path: null }).logoPath).toBeNull();
  });
});

describe("getNetwork", () => {
  it("fetches /network/{id}", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawNetwork });
    vi.stubGlobal("fetch", fetchMock);
    const network = await getNetwork(213);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/network/213");
    expect(network.name).toBe(rawNetwork.name);
  });

  it("lets a TMDB 404 surface as a TmdbError so the route can call notFound()", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }));
    await expect(getNetwork(999999999)).rejects.toMatchObject({ name: "TmdbError", status: 404 });
  });
});
