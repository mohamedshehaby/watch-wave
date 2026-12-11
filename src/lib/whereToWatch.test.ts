import { describe, expect, it } from "vitest";
import {
  MAX_SERVICES, SERVICES_SCAN_MAX, prefsOf, regionName, servicesPage, withServices,
} from "@/lib/whereToWatch";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

// The summary is a structured value; the English sentence it renders to must not change.
const t = createTranslator({ locale: "en", messages: messages.en, namespace: "shared.services" });
const sentence = (summary: ReturnType<typeof servicesPage>["summary"]) => t(summary.kind, summary);

describe("prefsOf", () => {
  it("is null signed out and without a country, even when ids are stored", () => {
    expect(prefsOf(null)).toBeNull();
    expect(prefsOf(undefined)).toBeNull();
    expect(prefsOf({ watchRegion: null, watchProviderIds: [] })).toBeNull();
    expect(prefsOf({ watchRegion: null, watchProviderIds: [8] })).toBeNull();
  });

  it("gives the country and the ids", () => {
    expect(prefsOf({ watchRegion: "GB", watchProviderIds: [8, 337] })).toEqual({ region: "GB", providerIds: [8, 337] });
    expect(prefsOf({ watchRegion: "GB", watchProviderIds: [] })).toEqual({ region: "GB", providerIds: [] });
  });
});

describe("withServices", () => {
  it("keeps prefs only when they name at least one service", () => {
    expect(withServices(null)).toBeNull();
    expect(withServices({ region: "GB", providerIds: [] })).toBeNull();
    expect(withServices({ region: "GB", providerIds: [8] })).toEqual({ region: "GB", providerIds: [8] });
  });
});

describe("servicesPage with a search or sort", () => {
  it.each([
    [{ q: "x" }, 1, "1 of your 1 matching title"],
    [{ type: "tv" as const }, 9, "1 of your 9 matching titles"],
    [{ sort: "oldest" as const }, 9, "1 of your 9 titles"],
    [{ sort: "oldest" as const }, 201, "1 among your 200 least recently added titles"],
    [{ sort: "title" as const }, 201, "1 among the first 200 of your titles from A to Z"],
    [{ q: "x" }, Infinity, "1 among your 200 most recently added matching titles"],
  ])("%o of %d", (find, total, summary) => {
    expect(sentence(servicesPage([1], total, 1, find).summary)).toBe(summary);
  });
});

describe("servicesPage", () => {
  const matches = Array.from({ length: 45 }, (_, i) => i);

  it("slices the matches 20 at a time and counts the pages", () => {
    expect(servicesPage(matches, 87, 1)).toMatchObject({ items: matches.slice(0, 20), pages: 3 });
    expect(servicesPage(matches, 87, 3)).toMatchObject({ items: [40, 41, 42, 43, 44], pages: 3 });
    // Past the end: no items, so the view redirects to `pages`.
    expect(servicesPage(matches, 87, 9)).toMatchObject({ items: [], pages: 3 });
  });

  it("says how many of the user's titles match, or that it looked at the newest 200 only", () => {
    expect(sentence(servicesPage(matches, 87, 1).summary)).toBe("45 of your 87 titles");
    expect(sentence(servicesPage([1], 1, 1).summary)).toBe("1 of your 1 title");
    expect(SERVICES_SCAN_MAX).toBe(200);
    expect(sentence(servicesPage(matches, 200, 1).summary)).toBe("45 of your 200 titles");
    expect(sentence(servicesPage(matches, 201, 1).summary)).toBe("45 among your 200 most recently added titles");
  });

  it("has no pages when nothing matches", () => {
    expect(servicesPage([], 12, 1)).toMatchObject({ items: [], pages: 0 });
  });
});

describe("regionName", () => {
  it("names a country in the page's language and falls back to the code", () => {
    expect(regionName("GB", "en")).toBe("United Kingdom");
    expect(regionName("US", "en")).toBe("United States");
    expect(regionName("GB", "ar")).toBe("المملكة المتحدة");
    expect(regionName("not a code", "en")).toBe("not a code");
  });

  it("caps services at 50", () => {
    expect(MAX_SERVICES).toBe(50);
  });
});
