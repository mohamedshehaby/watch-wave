import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";
import { DEFAULT_PREFERENCES, type PreferencesInput } from "@/lib/preferences";

// The Arabic page: the same form with the Arabic messages (the setup file's mock is English).
const ar = (namespace: string) =>
  createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" });
vi.mock("next-intl", () => ({ useLocale: () => "ar", useTranslations: (namespace: string) => ar(namespace) }));
const m = vi.hoisted(() => ({ set: vi.fn(), success: vi.fn() }));
vi.mock("@/lib/actions/preferences", () => ({ setPreferences: m.set }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  return { ...actual, toast: { ...actual.toast, success: m.success } };
});
vi.mock("@/features/media/DiscoverFilters", async () => {
  const { Filter, Option } = await import("./preferencesTestPickers");
  return { Filter, Option };
});
vi.mock("@/features/profiles/WhereToWatchPickers", async () => {
  const { GenresPicker } = await import("./preferencesTestPickers");
  return { GenresPicker };
});

import PreferencesForm from "./PreferencesForm";

const assign = vi.fn();
const renderForm = (welcome = false) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PreferencesForm initial={DEFAULT_PREFERENCES} movieGenres={[]} tvGenres={[]} welcome={welcome} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  // The action answers the stored row; the form sends the email switch only when it was moved.
  m.set.mockImplementation(async (input: PreferencesInput) => ({ emailNewEpisodes: false, ...input }));
  vi.stubGlobal("location", { assign });
});

describe("the preferences form in Arabic", () => {
  it("labels, options and the saved toast are Arabic", async () => {
    renderForm();
    const language = screen.getByLabelText("اللغة بعد تسجيل الدخول");
    expect(Array.from(language.querySelectorAll("option")).map((o) => o.textContent)).toEqual(["لغة صفحة الدخول", "English", "العربية"]);
    const start = screen.getByLabelText("صفحة البداية");
    expect(Array.from(start.querySelectorAll("option")).map((o) => o.textContent)).toEqual(["الرئيسية", "قائمة المشاهدة", "الحلقات القادمة"]);
    expect(screen.getByRole("switch", { name: "إخفاء حرق الأحداث" })).toBeInTheDocument();
    expect(screen.getByText(/إلى أن تختار «إظهار»/)).toBeInTheDocument();
    // The default render has no verified address: the switch is there, disabled, with the reason.
    expect(screen.getByRole("switch", { name: "أرسل لي بريدًا عند عرض حلقة جديدة" })).toBeDisabled();
    expect(screen.getByText(/لا عنوان الحلقة ولا أحداثها/)).toBeInTheDocument();
    expect(screen.getByText(/أكّد بريدك الإلكتروني لتفعيل هذا الخيار/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "حفظ التفضيلات" }));
    await waitFor(() => expect(m.success).toHaveBeenCalledWith("تم حفظ تفضيلاتك."));
  });

  it("the refusal is Arabic", async () => {
    m.set.mockResolvedValue({ error: "invalid" });
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "حفظ التفضيلات" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("اختر 10 أنواع على الأكثر من كل فئة.");
  });

  it("/ar/welcome: Skip with no language chosen ends at the Arabic home", async () => {
    renderForm(true);
    await userEvent.click(screen.getByRole("button", { name: "التخطّي الآن" }));
    expect(assign).toHaveBeenLastCalledWith("/ar");
  });

  it("/ar/welcome: English chosen, Save and continue ends at /", async () => {
    renderForm(true);
    await userEvent.selectOptions(screen.getByLabelText("اللغة بعد تسجيل الدخول"), "en");
    await userEvent.click(screen.getByRole("button", { name: "حفظ ومتابعة" }));
    await waitFor(() => expect(assign).toHaveBeenLastCalledWith("/"));
  });

  it("the server-only section strings exist in Arabic", () => {
    const t = createTranslator({ locale: "ar", messages: messages.ar, namespace: "account" });
    expect(t("preferences.title")).toBe("التفضيلات");
    expect(t("welcome.heading")).toBe("مرحبًا بك في Watch Wave");
  });
});
