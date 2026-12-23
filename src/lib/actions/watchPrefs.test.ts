import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCurrentUserId, mockUpdate, mockRegions, mockCatalogue, mockCurrentUser, mockWhereToWatch } = vi.hoisted(() => ({
  mockCurrentUser: vi.fn(),
  mockWhereToWatch: vi.fn(),
  mockCurrentUserId: vi.fn(),
  mockUpdate: vi.fn(),
  mockRegions: vi.fn(),
  mockCatalogue: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/db", () => ({ default: { user: { update: mockUpdate } } }));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: mockCurrentUser }));
vi.mock("@/lib/tmdb/providers", () => ({
  PROVIDER_REGION: "US",
  getWhereToWatch: mockWhereToWatch,
  getProviderRegions: mockRegions,
  getProviderCatalogue: mockCatalogue,
}));

import { getPersonalWhereToWatch, getServiceCatalogue, setWatchPrefs } from "@/lib/actions/watchPrefs";

beforeEach(() => {
  vi.resetAllMocks();
  mockCurrentUserId.mockResolvedValue("user1");
  mockRegions.mockResolvedValue(["GB", "SE", "US"]);
});

function expectUntouched() {
  expect(mockCurrentUserId).not.toHaveBeenCalled();
  expect(mockRegions).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
}

describe("setWatchPrefs", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  it.each([
    ["a lower-case code", { region: "gb", providerIds: [8] }],
    ["a three-letter code", { region: "GBR", providerIds: [8] }],
    ["an empty code", { region: "", providerIds: [8] }],
    ["a non-integer id", { region: "GB", providerIds: [8.5] }],
    ["a negative id", { region: "GB", providerIds: [-8] }],
    ["a zero id", { region: "GB", providerIds: [0] }],
    ["an id past INTEGER", { region: "GB", providerIds: [2 ** 31] }],
    ["a string id", { region: "GB", providerIds: ["8"] }],
    ["51 ids", { region: "GB", providerIds: ids(51) }],
    ["ids without a country", { region: null, providerIds: [8] }],
    ["no ids field", { region: "GB" }],
    ["null", null],
    ["undefined", undefined],
  ])("rejects %s as invalid before the session check", async (_label, input) => {
    expect(await setWatchPrefs(input as never)).toEqual({ error: "invalid" });
    expectUntouched();
  });

  it("answers unauthenticated signed out, without asking TMDB or writing", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await setWatchPrefs({ region: "GB", providerIds: [8] })).toEqual({ error: "unauthenticated" });
    expect(mockRegions).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects a well-formed code TMDB has no watch data for", async () => {
    expect(await setWatchPrefs({ region: "ZZ", providerIds: [8] })).toEqual({ error: "invalid" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("writes only the current user's row, ids deduped and sorted", async () => {
    expect(await setWatchPrefs({ region: "GB", providerIds: [337, 8, 9, 8] })).toEqual({
      region: "GB",
      providerIds: [8, 9, 337],
    });
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "user1" },
      data: { watchRegion: "GB", watchProviderIds: [8, 9, 337] },
    });
  });

  it("accepts 50 services and a country without services", async () => {
    expect(await setWatchPrefs({ region: "SE", providerIds: ids(50) })).toEqual({ region: "SE", providerIds: ids(50) });
    expect(await setWatchPrefs({ region: "US", providerIds: [] })).toEqual({ region: "US", providerIds: [] });
  });

  it("clears to null and [] without asking TMDB", async () => {
    expect(await setWatchPrefs({ region: null, providerIds: [] })).toEqual({ region: null, providerIds: [] });
    expect(mockRegions).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "user1" },
      data: { watchRegion: null, watchProviderIds: [] },
    });
  });
});

describe("getServiceCatalogue", () => {
  it.each(["gb", "GBR", "", null, 7])("rejects %j as invalid with no session check and no fetch", async (region) => {
    expect(await getServiceCatalogue(region as never)).toEqual({ error: "invalid" });
    expect(mockCurrentUserId).not.toHaveBeenCalled();
    expect(mockCatalogue).not.toHaveBeenCalled();
  });

  it("is not an open TMDB proxy: signed out answers unauthenticated with no fetch", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getServiceCatalogue("GB")).toEqual({ error: "unauthenticated" });
    expect(mockCatalogue).not.toHaveBeenCalled();
  });

  it("returns the country's services as id, name and logo", async () => {
    mockCatalogue.mockResolvedValue([{ id: 8, name: "Netflix", logoPath: "/n.png", priority: 1 }]);
    expect(await getServiceCatalogue("GB")).toEqual([{ id: 8, name: "Netflix", logoPath: "/n.png" }]);
    expect(mockCatalogue).toHaveBeenCalledWith("GB");
  });
});

describe("getPersonalWhereToWatch", () => {
  const providers = { link: null, flatrate: [], rent: [], buy: [] };
  const netflix = { id: 8, name: "Netflix", logoPath: "/n.jpg", priority: 1 };

  it("refuses a malformed title before reading the session", async () => {
    await expect(getPersonalWhereToWatch("person" as "tv", 1, "en")).rejects.toThrow();
    await expect(getPersonalWhereToWatch("movie", -1, "en")).rejects.toThrow();
    expect(mockCurrentUser).not.toHaveBeenCalled();
  });

  it("is null signed out, without asking TMDB", async () => {
    mockCurrentUser.mockResolvedValue(null);
    expect(await getPersonalWhereToWatch("movie", 634649, "en")).toBeNull();
    expect(mockWhereToWatch).not.toHaveBeenCalled();
  });

  it("without a saved country: the United States, not saved", async () => {
    mockCurrentUser.mockResolvedValue({ id: "user1", watchRegion: null, watchProviderIds: [8] });
    mockWhereToWatch.mockResolvedValue({ providers, yours: null });
    expect(await getPersonalWhereToWatch("movie", 634649, "en")).toEqual({
      providers, country: "United States", saved: false, yours: null,
    });
    expect(mockWhereToWatch).toHaveBeenCalledWith("movie", 634649, null);
  });

  it("with a country and services: that country, named in the page's language, and the user's offers", async () => {
    mockCurrentUser.mockResolvedValue({ id: "user1", watchRegion: "GB", watchProviderIds: [8] });
    mockWhereToWatch.mockResolvedValue({ providers, yours: [netflix] });
    expect(await getPersonalWhereToWatch("tv", 1399, "en")).toEqual({
      providers, country: "United Kingdom", saved: true, yours: [netflix],
    });
    expect(mockWhereToWatch).toHaveBeenCalledWith("tv", 1399, { region: "GB", providerIds: [8] });
    expect((await getPersonalWhereToWatch("tv", 1399, "ar"))?.country).toBe("المملكة المتحدة");
    // Anything that is not a locale of the site is English.
    expect((await getPersonalWhereToWatch("tv", 1399, "xx"))?.country).toBe("United Kingdom");
  });
});
