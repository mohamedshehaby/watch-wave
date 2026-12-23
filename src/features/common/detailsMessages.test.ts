import { describe, expect, it } from "vitest";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

const ar = createTranslator({ locale: "ar", messages: messages.ar, namespace: "details" });
const en = createTranslator({ locale: "en", messages: messages.en, namespace: "details" });

describe("details messages", () => {
  it("keeps the English collection line the harness reads", () => {
    expect(en("client.collection.progress", { watched: 2, total: 5 })).toBe("You have watched 2 of 5.");
  });

  it("counts watched films with the Arabic plural forms and Latin digits", () => {
    const line = (watched: number) => ar("client.collection.progress", { watched, total: 120 });
    expect(line(1)).toBe("شاهدتَ فيلمًا واحدًا من أصل 120.");
    expect(line(2)).toBe("شاهدتَ فيلمين من أصل 120.");
    expect(line(3)).toBe("شاهدتَ 3 أفلام من أصل 120.");
    expect(line(11)).toBe("شاهدتَ 11 فيلمًا من أصل 120.");
    expect(line(100)).toBe("شاهدتَ 100 فيلم من أصل 120.");
  });

  it("uses the glossary's words for the hero controls and the crew", () => {
    expect(ar("client.favorite.add")).toBe("إضافة إلى المفضّلة");
    expect(ar("client.favorite.remove")).toBe("إزالة من المفضّلة");
    expect(ar("client.rating.change", { value: 9 })).toBe("تقييمك: 9 من 10. تغيير التقييم");
    expect([ar("crew.directedBy"), ar("crew.writtenBy"), ar("crew.createdBy")]).toEqual(["إخراج", "تأليف", "ابتكار"]);
    expect([ar("client.whereToWatch.stream"), ar("client.whereToWatch.rent"), ar("client.whereToWatch.buy")]).toEqual(["بثّ", "استئجار", "شراء"]);
    expect(ar("client.whereToWatch.credit")).toContain("JustWatch");
  });
});
