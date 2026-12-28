import { describe, expect, it } from "vitest";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

const ar = createTranslator({ locale: "ar", messages: messages.ar, namespace: "account" });
const en = createTranslator({ locale: "en", messages: messages.en, namespace: "account" });

describe("account messages", () => {
  it("counts services in Arabic with every plural form and Latin digits", () => {
    const count = (n: number) => ar("client.whereToWatch.services.count", { count: n });
    expect([0, 1, 2, 3, 11, 100].map(count)).toEqual(["بلا خدمات", "خدمة واحدة", "خدمتان", "3 خدمات", "11 خدمة", "100 خدمة"]);
    expect(ar("whereToWatch.saved", { region: "EG", count: 2 })).toBe("إعداداتك المحفوظة: EG، خدمتان");
    expect(ar("client.whereToWatch.unlisted", { count: 3 })).toBe("3 خدمات اخترتها غير متوفّرة في هذا البلد وستُزال عند الحفظ.");
  });

  it("keeps the English sentences the code used to build", () => {
    expect(en("whereToWatch.saved", { region: "US", count: 1 })).toBe("Saved: US, 1 service");
    expect(en("whereToWatch.saved", { region: "US", count: 0 })).toBe("Saved: US, 0 services");
    expect(en("client.whereToWatch.unlisted", { count: 1 })).toBe(
      "1 service you picked isn't listed for this country and will be removed when you save.",
    );
    expect(en("client.whereToWatch.unlisted", { count: 2 })).toBe(
      "2 services you picked aren't listed for this country and will be removed when you save.",
    );
    expect(en("data.description")).toContain("everything you've saved here.");
  });

  // signed-in/account.mjs clicks the name form's "Save" by exact name.
  it("never names the where-to-watch save button like the name form's", () => {
    for (const t of [en, ar]) expect(t("client.whereToWatch.save")).not.toBe(t("client.name.save"));
    expect(en("client.name.save")).toBe("Save");
    expect(en("client.whereToWatch.save")).toBe("Save country and services");
  });

  // signed-in/preferences.mjs clicks "Save preferences" by exact name.
  it("names the preferences buttons unlike any other button on the page, and counts genres in every Arabic form", () => {
    expect(en("client.preferences.save")).toBe("Save preferences");
    const keys = [
      "client.preferences.save", "client.preferences.saveAndContinue", "client.preferences.skip",
      "client.name.save", "client.whereToWatch.save", "client.whereToWatch.clear",
      "client.security.change.submit", "client.security.set.submit", "client.security.everywhere.button",
    ] as const;
    for (const t of [en, ar]) expect(new Set(keys.map((key) => t(key))).size).toBe(keys.length);
    const count = (n: number) => ar("client.preferences.genres.count", { count: n });
    expect([0, 1, 2, 3, 11, 100].map(count)).toEqual(["بلا أنواع", "نوع واحد", "نوعان", "3 أنواع", "11 نوعًا", "100 نوع"]);
    expect(en("client.preferences.genres.count", { count: 1 })).toBe("1 genre");
    expect(en("client.preferences.genres.count", { count: 4 })).toBe("4 genres");
    // The two languages are named in their own language on both pages.
    for (const t of [en, ar]) expect([t("client.preferences.language.en"), t("client.preferences.language.ar")]).toEqual(["English", "العربية"]);
  });

  // The switch's explanation points at VerifyEmailBanner's button by its label.
  it("names the resend button, as labelled, where the new-episode switch says to verify first", () => {
    for (const t of [en, ar]) {
      expect(t("client.preferences.emailNewEpisodes.unverified")).toContain(t("client.verify.resend"));
    }
    expect(en("client.preferences.emailNewEpisodes.label")).toBe("Email me when a new episode airs");
  });

  it("names the security buttons unlike any other button on the page", () => {
    const security = ["client.security.change.submit", "client.security.set.submit", "client.security.everywhere.button"] as const;
    expect(security.map((key) => en(key))).toEqual(["Change password", "Set password", "Sign out everywhere"]);
    const others = ["client.name.save", "client.whereToWatch.save", "client.danger.signOut", "client.danger.delete"] as const;
    for (const t of [en, ar]) {
      const labels = [...security, ...others].map((key) => t(key));
      expect(new Set(labels).size).toBe(labels.length);
    }
  });
});
