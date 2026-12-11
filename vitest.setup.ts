import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

afterEach(() => cleanup());

const testTranslator = (namespace?: string) =>
  createTranslator({ locale: "en", messages: messages.en, namespace: namespace as never, timeZone: "UTC" });

// i18n in unit tests: English, with the real messages, and no provider to wrap. A component under
// test renders exactly the English it renders in the app, so existing assertions on text hold.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  return {
    ...actual,
    useLocale: () => "en",
    useTranslations: (namespace?: string) => testTranslator(namespace),
  };
});
vi.mock("next-intl/server", () => ({
  getLocale: async () => "en",
  setRequestLocale: () => {},
  getTranslations: async (arg?: string | { namespace?: string }) =>
    testTranslator(typeof arg === "string" ? arg : arg?.namespace),
}));
// The locale-aware navigation is next's own in tests, so `vi.mock("next/navigation")` keeps working.
vi.mock("@/i18n/navigation", async () => {
  const navigation = await import("next/navigation");
  const { default: Link } = await import("next/link");
  return {
    Link,
    useRouter: () => navigation.useRouter(),
    usePathname: () => navigation.usePathname(),
    getPathname: ({ href }: { href: string }) => href,
  };
});
// English unless a test says otherwise: vi.mocked(locale).mockResolvedValueOnce("ar").
vi.mock("next/root-params", () => ({ locale: vi.fn(async () => "en") }));
