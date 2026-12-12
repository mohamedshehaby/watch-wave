import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

// Arabic, for this file only: the forms render through the real Arabic messages.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" }),
  };
});
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));
vi.mock("@/lib/actions", () => ({ createAccount: vi.fn() }));

import AuthForm from "./AuthForm";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Every code an auth action, schema or form can answer with (design section 8).
const CODES = [
  "nameTooShort",
  "nameTooLong",
  "emailInvalid",
  "passwordTooShort",
  "emailExists",
  "tooManyAttempts",
  "signUpFailed",
  "invalidCredentials",
  "unreachable",
  "invalidLink",
  "resetFailed",
] as const;

describe("auth messages", () => {
  it.each(CODES)("has an Arabic sentence for the code %s", (code) => {
    expect(messages.ar.auth.client.errors[code]).toMatch(/[؀-ۿ]/);
    expect(messages.en.auth.client.errors[code]).toMatch(/^[A-Z]/);
  });

  it("keeps one generic sign-in failure and one rate-limit sentence in each language", () => {
    for (const locale of ["en", "ar"] as const) {
      const { invalidCredentials, tooManyAttempts } = messages[locale].auth.client.errors;
      // Neither says whether the account exists.
      expect(invalidCredentials).not.toMatch(/exist|account|حساب|موجود/i);
      expect(tooManyAttempts).not.toMatch(/exist|account|حساب|موجود/i);
    }
    expect(messages.ar.auth.client.forgot.sent).toMatch(/^إذا كان هناك حساب/);
  });

  it("renders the sign-in form in Arabic, with left-to-right email and password fields", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthForm />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("heading", { name: "تسجيل الدخول" })).toBeTruthy();
    expect(screen.getByLabelText("البريد الإلكتروني").getAttribute("dir")).toBe("ltr");
    expect(screen.getByLabelText("كلمة المرور").getAttribute("dir")).toBe("ltr");
    expect(screen.getByRole("link", { name: "نسيت كلمة المرور؟" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "إنشاء حساب" })).toBeTruthy();
  });
});
