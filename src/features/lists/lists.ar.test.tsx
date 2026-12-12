import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

// Arabic for this file: the real Arabic messages and the "ar" locale, where the global setup gives English.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  const { createTranslator: create } = await vi.importActual<typeof import("use-intl/core")>("use-intl/core");
  const { messages: all } = await vi.importActual<typeof import("@/i18n/messages")>("@/i18n/messages");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      create({ locale: "ar", messages: all.ar, namespace: namespace as never, timeZone: "UTC" }),
  };
});
vi.mock("@/lib/actions/customLists", () => ({ setListSharing: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import ShareListControl from "./ShareListControl";

const ar = createTranslator({ locale: "ar", messages: messages.ar, namespace: "lists", timeZone: "UTC" });
const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";

describe("lists in Arabic", () => {
  it.each([
    [1, "في قائمة واحدة. تغيير القوائم"],
    [2, "في قائمتين. تغيير القوائم"],
    [3, "في 3 قوائم. تغيير القوائم"],
    [11, "في 11 قائمة. تغيير القوائم"],
  ])("the hero trigger counts %i list(s) with the right plural and Latin digits", (count, text) => {
    expect(ar("client.control.inLists", { count })).toBe(text);
  });

  it.each([
    [0, "لا أعمال · قائمة على Watch Wave"],
    [1, "عمل واحد · قائمة على Watch Wave"],
    [2, "عملان · قائمة على Watch Wave"],
    [5, "5 أعمال · قائمة على Watch Wave"],
    [12, "12 عملًا · قائمة على Watch Wave"],
    [500, "500 عمل · قائمة على Watch Wave"],
  ])("the shared page says how many titles (%i), keeping the brand Latin", (count, text) => {
    expect(ar("shared.summary", { count })).toBe(text);
    expect(ar("meta.sharedDescription", { count })).toBe(`قائمة على Watch Wave · ${text.split(" · ")[0]}`);
  });

  it("the limit messages carry their numbers", () => {
    expect(ar("client.control.full", { max: "500" })).toBe("تحتوي هذه القائمة على 500 عمل بالفعل.");
    expect(ar("client.newList.errors.limit", { max: "50" })).toBe("يمكنك إنشاء 50 قائمة كحد أقصى.");
  });

  it("the owner's share link opens the Arabic shared page, in a left-to-right field", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ShareListControl listId="cjld2cjxh0000qzrmn831i7rn" name="أفلام العطلة" token={TOKEN} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("switch", { name: "المشاركة عبر رابط" })).toBeChecked();
    const field = screen.getByLabelText("رابط المشاركة");
    expect(field).toHaveValue(`${window.location.origin}/ar/l/${TOKEN}`);
    expect(field).toHaveAttribute("dir", "ltr");
    expect(screen.getByRole("button", { name: "نسخ الرابط" })).toBeInTheDocument();
  });
});
