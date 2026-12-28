import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

// The Arabic page: the same components with the Arabic messages (the setup file's mock is English).
const ar = (namespace: string) =>
  createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" });
vi.mock("next-intl", () => ({ useLocale: () => "ar", useTranslations: (namespace: string) => ar(namespace) }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "ar", getTranslations: async (namespace: string) => ar(namespace) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/Pagination", () => ({ default: () => null }));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: async () => ({ id: "u1" }) }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ user: { id: "u1" }, isLoading: false, error: null }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => vi.fn() }));
const m = vi.hoisted(() => ({ page: vi.fn(), getNote: vi.fn(), setNote: vi.fn() }));
vi.mock("@/lib/actions/notes", () => ({ getNotesPage: m.page, setNote: m.setNote }));
vi.mock("@/features/library/titleState", () => ({ loadTitleState: async () => ({ note: await m.getNote() }) }));

import NotesView from "@/features/notes/NotesView";
import TitleNote from "@/features/notes/TitleNote";
import { dropNoteDrafts, setNoteDraft } from "@/features/notes/noteDrafts";

beforeEach(() => dropNoteDrafts());

describe("notes in Arabic", () => {
  it("/notes: heading, search, the UTC edit date and a stored title that sets its own direction", async () => {
    m.page.mockResolvedValue({
      items: [{ mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: null, body: "note", updatedAt: new Date("2026-12-07T23:30:00.000Z") }],
      total: 1, pageSize: 20,
    });
    render(await NotesView({ q: "", page: 1 }));
    expect(screen.getByRole("heading", { level: 1, name: "ملاحظاتك" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "ابحث في ملاحظاتك" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "The Matrix" })).toHaveAttribute("dir", "auto");
    const time = screen.getByText("7 ديسمبر 2026");
    expect(time).toHaveAttribute("datetime", "2026-12-07");
    expect(time.parentElement).toHaveTextContent("آخر تعديل: 7 ديسمبر 2026");
  });

  it("/notes: isolates the search inside the no-match sentence", async () => {
    m.page.mockResolvedValue({ items: [], total: 0, pageSize: 20 });
    render(await NotesView({ q: "matrix", page: 1 }));
    expect(screen.getByText("لا توجد ملاحظات تطابق «\u2068matrix\u2069».")).toBeInTheDocument();
  });

  it("the editor: Arabic labels, a counter that reads left to right, the limit and the sign-in link", async () => {
    m.getNote.mockResolvedValue({ body: null, updatedAt: null });
    m.setNote.mockResolvedValue({ error: "unauthenticated" });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TitleNote mediaType="movie" tmdbId={603} title="The Matrix" posterPath={null} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "إضافة ملاحظة" }));
    const box = screen.getByRole("textbox", { name: "ملاحظتك" });
    expect(box).toHaveAttribute("dir", "auto");
    fireEvent.change(box, { target: { value: "x".repeat(2001) } });
    expect(screen.getByText("لا يراها أحد غيرك. \u20662001 / 2000\u2069")).toBeInTheDocument();
    expect(screen.getByText("الحد الأقصى لطول الملاحظة 2000 حرف.")).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "مرحبا" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("لم تعد مسجّل الدخول بهذا الحساب");
    expect(screen.getByRole("link", { name: "سجّل الدخول إليه في علامة تبويب جديدة" })).toHaveAttribute("target", "_blank");
    // A failed save never loses the text.
    expect(box).toHaveValue("مرحبا");
  });

  it("the editor: a note changed elsewhere, the other version setting its own direction, and the two choices", async () => {
    m.getNote.mockResolvedValue({ body: "قديمة", updatedAt: "2026-12-20T10:00:00.000Z" });
    m.setNote.mockResolvedValue({ error: "conflict", body: "Newer, from the phone", updatedAt: "2026-12-21T08:30:00.250Z" });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TitleNote mediaType="movie" tmdbId={603} title="The Matrix" posterPath={null} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "تعديل ملاحظتك" }));
    const box = screen.getByRole("textbox", { name: "ملاحظتك" });
    fireEvent.change(box, { target: { value: "ملاحظتي" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("النسخة الأخرى")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "تغيّرت هذه الملاحظة في مكان آخر بعد أن فتحتها، لذا لم يُحفظ تعديلك. ما كتبته ما زال في خانة الملاحظة.",
    );
    expect(screen.getByText("Newer, from the phone")).toHaveAttribute("dir", "auto");
    expect(screen.getByRole("button", { name: "حفظ نسختي على أي حال" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تجاهل نسختي" })).toBeInTheDocument();
    expect(box).toHaveValue("ملاحظتي");

    // Deleted elsewhere: its own sentence, and nothing to show beside the text.
    m.setNote.mockResolvedValue({ error: "conflict", body: null, updatedAt: null });
    fireEvent.click(screen.getByRole("button", { name: "حفظ نسختي على أي حال" }));
    expect(await screen.findByText(/^حُذفت هذه الملاحظة في مكان آخر/)).toBeInTheDocument();
    expect(screen.queryByText("النسخة الأخرى")).toBeNull();
  });

  it("the editor: a delete refused because the note changed elsewhere, with the ordinary buttons", () => {
    // The state a refused delete leaves (the confirmation dialog needs browser APIs jsdom lacks).
    setNoteDraft("u1:movie:603", { opened: "Newer", version: "2026-12-21T08:30:00.250Z", text: "Newer", conflict: "other" });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TitleNote mediaType="movie" tmdbId={603} title="The Matrix" posterPath={null} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "تغيّرت هذه الملاحظة في مكان آخر بعد أن فتحتها، لذا لم تُحذف. تعرض خانة الملاحظة الآن نسختها الحالية.",
    );
    expect(screen.getByRole("textbox", { name: "ملاحظتك" })).toHaveValue("Newer");
    expect(screen.getByRole("button", { name: "حفظ" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إلغاء" })).toBeInTheDocument();
    expect(screen.queryByText("النسخة الأخرى")).toBeNull();
  });
});
