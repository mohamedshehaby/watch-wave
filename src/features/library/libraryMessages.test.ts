import { describe, expect, it } from "vitest";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";
import { LIBRARY_SORTS, RATED_SORTS } from "@/lib/libraryFind";
import { WATCHLIST_TABS } from "./watchlistTabs";

const translator = (locale: "en" | "ar") =>
  createTranslator({ locale, messages: messages[locale], namespace: "library", timeZone: "UTC" });

describe("library messages", () => {
  it("keeps the toolbar's English match count as it was", () => {
    const t = translator("en");
    expect([0, 1, 2, 1234].map((count) => t("client.toolbar.matches", { count }))).toEqual([
      "No titles match.",
      "1 title matches.",
      "2 titles match.",
      "1234 titles match.",
    ]);
  });

  it("counts matches in Arabic through all six plural forms, with Latin digits", () => {
    const t = translator("ar");
    expect([0, 1, 2, 3, 11, 100, 1234].map((count) => t("client.toolbar.matches", { count }))).toEqual([
      "لا توجد أعمال مطابقة.",
      "عمل واحد مطابق.",
      "عملان مطابقان.",
      "3 أعمال مطابقة.",
      "11 عملًا مطابقًا.",
      "100 عمل مطابق.",
      "1234 عملًا مطابقًا.",
    ]);
  });

  it("has a label and an empty text for every tab and a label for every sort, in both languages", () => {
    for (const locale of ["en", "ar"] as const) {
      const t = translator(locale);
      for (const tab of WATCHLIST_TABS) {
        expect(t.has(`client.tabs.${tab.label}`)).toBe(true);
        expect(t.has(`watchlist.empty.${tab.emptyText}`)).toBe(true);
      }
      for (const sort of [...LIBRARY_SORTS, ...RATED_SORTS]) expect(t.has(`client.toolbar.sorts.${sort}`)).toBe(true);
    }
    expect(translator("ar")("client.tabs.watched")).toBe("تمّت المشاهدة");
  });

  it("words an upcoming episode and the status actions in Arabic", () => {
    const t = translator("ar");
    expect(t("upcoming.episode", { season: 2, episode: 5 })).toBe("الموسم 2 · الحلقة 5");
    expect(t.markup("upcoming.episodeNamed", { season: 2, episode: 5, name: "Pilot", bdi: (c) => `<bdi>${c}</bdi>` })).toBe(
      "الموسم 2 · الحلقة 5 — <bdi>Pilot</bdi>",
    );
    expect(t("client.status.markUnwatched")).toBe("إزالة علامة «تمّت المشاهدة»");
    expect(t("watchlist.noneOnServices", { filtered: "yes" })).toBe("لا يتوفّر أي من الأعمال المطابقة على خدماتك.");
  });
});
