import { describe, expect, it } from "vitest";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";
import { departmentKey } from "@/lib/types";

const ar = createTranslator({ locale: "ar", messages: messages.ar, namespace: "people" });
const en = createTranslator({ locale: "en", messages: messages.en, namespace: "people" });
// One department table in `common`, read by the person pages and the search palette alike.
const arDepartment = createTranslator({ locale: "ar", messages: messages.ar, namespace: "common.departments" });
const enDepartment = createTranslator({ locale: "en", messages: messages.en, namespace: "common.departments" });

// TMDB sends departments in English in every language (checked 2026-12-12: `known_for_department` is
// "Acting" under language=ar-SA), so the English message of each key must be TMDB's own string.
const TMDB_DEPARTMENTS = [
  "Acting", "Art", "Camera", "Costume & Make-Up", "Creator", "Crew", "Directing", "Editing", "Lighting",
  "Production", "Sound", "Visual Effects", "Writing",
];

describe("departments", () => {
  it("maps every TMDB department to a message whose English is the department itself", () => {
    for (const department of TMDB_DEPARTMENTS) {
      const key = departmentKey(department);
      expect(key, department).not.toBeNull();
      expect(enDepartment(key!)).toBe(department);
      expect(arDepartment(key!)).toMatch(/[؀-ۿ]/);
    }
    expect(Object.keys(messages.en.common.departments)).toHaveLength(TMDB_DEPARTMENTS.length);
  });

  it("uses the glossary's Arabic for the four common ones", () => {
    expect(["Acting", "Directing", "Writing", "Production"].map((d) => arDepartment(departmentKey(d)!))).toEqual([
      "التمثيل", "الإخراج", "الكتابة", "الإنتاج",
    ]);
  });

  it("has no key for a missing or unknown department, nor for an Object.prototype name", () => {
    for (const value of [null, "", "Stunts", "acting", "constructor", "toString"]) expect(departmentKey(value)).toBeNull();
  });
});

describe("Arabic wording with arguments", () => {
  it("isolates the person's name in the follow button's accessible name (an attribute cannot hold <bdi>)", () => {
    expect(ar("client.follow.followName", { name: "Brad Pitt" })).toBe("متابعة ⁨Brad Pitt⁩");
    expect(ar("client.follow.unfollowName", { name: "Brad Pitt" })).toBe("تمّت المتابعة: ⁨Brad Pitt⁩. إلغاء المتابعة");
    expect(en("client.follow.followName", { name: "Brad Pitt" })).toBe("Follow Brad Pitt");
    expect(en("client.follow.unfollowName", { name: "Brad Pitt" })).toBe("Following Brad Pitt. Unfollow");
  });

  it("prints counts with Latin digits", () => {
    expect(ar("client.follow.limit", { max: 200 })).toBe("تتابع 200 شخص، وهو الحد الأقصى. ألغِ متابعة أحدهم أولًا.");
    expect(ar("client.filmography.movies", { count: 12 })).toBe("الأفلام (12)");
    expect(ar("client.filmography.showAll", { count: 12 })).toBe("عرض الكل (12)");
    expect(ar("following.people", { count: 51 })).toBe("من تتابعهم (51)");
    expect(ar("following.capped", { count: 50 })).toBe("تُعرض أعمال آخر 50 شخصًا تابعتهم.");
  });

  it("counts the people past the first two reasons in all six Arabic forms", () => {
    const more = (n: number) => ar.markup("feed.reasons", { more: n, shown: () => "…" });
    expect([0, 1, 2, 3, 11, 100].map(more)).toEqual([
      "…", "… · وشخص آخر", "… · وشخصان آخران", "… · و3 أشخاص آخرين", "… · و11 شخصًا آخر", "… · و100 شخص آخر",
    ]);
    expect([0, 1, 2].map((n) => en.markup("feed.reasons", { more: n, shown: () => "…" }))).toEqual(["…", "… +1 more", "… +2 more"]);
  });
});
