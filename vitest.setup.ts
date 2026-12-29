import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

afterEach(() => cleanup());

const testTranslator = (namespace?: string, locale: "en" | "ar" = "en") =>
  createTranslator({ locale, messages: messages[locale], namespace: namespace as never, timeZone: "UTC" });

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
  // English unless a test says otherwise: vi.mocked(getLocale).mockResolvedValueOnce("ar").
  getLocale: vi.fn(async () => "en"),
  setRequestLocale: () => {},
  // An explicit locale is honoured, so an Arabic email or action answer can be unit-tested.
  getTranslations: async (arg?: string | { namespace?: string; locale?: string }) =>
    typeof arg === "string" ? testTranslator(arg) : testTranslator(arg?.namespace, arg?.locale === "ar" ? "ar" : "en"),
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
// after() needs a request, so in unit tests it schedules nothing; a test that wants the callbacks mocks
// next/server itself (see src/lib/titleNames.test.ts).
vi.mock("next/server", () => ({ after: () => {} }));
