import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

// The Arabic page: the same component with the Arabic messages (the setup file's mock is English).
const ar = (namespace: string) =>
  createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" });
vi.mock("next-intl", () => ({ useLocale: () => "ar", useTranslations: (namespace: string) => ar(namespace) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const m = vi.hoisted(() => ({ change: vi.fn(), set: vi.fn(), everywhere: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/actions/account", () => ({ changePassword: m.change, setPassword: m.set, signOutEverywhere: m.everywhere }));
vi.mock("next-auth/react", () => ({ signIn: m.signIn, signOut: m.signOut }));
vi.mock("@heroui/react", async (orig) => {
  type P = { children?: ReactNode; isOpen?: boolean };
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  return {
    ...(await orig<typeof import("@heroui/react")>()),
    AlertDialog: {
      Backdrop: ({ isOpen, children }: P) => (isOpen ? <div>{children}</div> : null),
      Container: Passthrough,
      Dialog: ({ children }: P) => <div role="alertdialog">{children}</div>,
      Header: Passthrough,
      Heading: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
    },
  };
});

import SecuritySection from "@/features/profiles/SecuritySection";

const assign = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("location", { assign });
});

describe("the account page's security section in Arabic", () => {
  it("change password: Arabic labels, left-to-right fields, the field error, then a full load of /ar/profiles", async () => {
    m.change.mockResolvedValueOnce({ error: "wrongPassword" }).mockResolvedValueOnce({ ok: true });
    m.signIn.mockResolvedValue({ error: null });
    render(<SecuritySection email="ada@example.com" hasPassword />);
    expect(screen.getByRole("heading", { level: 2, name: "الأمان" })).toBeInTheDocument();
    expect(screen.getByText("تغيير كلمة المرور يسجّل خروجك من أجهزتك الأخرى.")).toBeInTheDocument();
    const current = screen.getByLabelText(/^كلمة المرور الحالية/);
    const next = screen.getByLabelText(/^كلمة المرور الجديدة/);
    expect(current).toHaveAttribute("dir", "ltr");
    expect(next).toHaveAttribute("dir", "ltr");
    fireEvent.change(current, { target: { value: "old-password" } });
    fireEvent.change(next, { target: { value: "new-password" } });
    fireEvent.click(screen.getByRole("button", { name: "تغيير كلمة المرور" }));
    expect(await screen.findByText("هذه ليست كلمة مرورك الحالية.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "تغيير كلمة المرور" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/ar/profiles"));
  });

  it("set a password: its own wording, and /ar/auth when the new sign-in fails", async () => {
    m.set.mockResolvedValue({ ok: true });
    m.signIn.mockResolvedValue({ error: "Invalid email or password" });
    render(<SecuritySection email="ada@example.com" hasPassword={false} />);
    expect(screen.getByRole("form", { name: "تعيين كلمة مرور" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^كلمة المرور الحالية/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/^كلمة المرور الجديدة/), { target: { value: "new-password" } });
    fireEvent.click(screen.getByRole("button", { name: "تعيين كلمة المرور" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/ar/auth"));
  });

  it("the generic failure never says the password is unchanged", async () => {
    m.set.mockRejectedValue(new Error("password set failed"));
    render(<SecuritySection email="ada@example.com" hasPassword={false} />);
    fireEvent.click(screen.getByRole("button", { name: "تعيين كلمة المرور" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ربما تغيّرت كلمة مرورك وربما لم تتغيّر");
  });

  it("sign out everywhere: asks in Arabic, then signs out to the Arabic home", async () => {
    m.everywhere.mockResolvedValue({ ok: true });
    render(<SecuritySection email="ada@example.com" hasPassword />);
    fireEvent.click(screen.getByRole("button", { name: "تسجيل الخروج من كل الأجهزة" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("هل تريد تسجيل الخروج من كل الأجهزة؟");
    expect(screen.getByRole("button", { name: "إلغاء" })).toBeInTheDocument();
    fireEvent.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "تسجيل الخروج من كل الأجهزة")!);
    await waitFor(() => expect(m.signOut).toHaveBeenCalledWith({ callbackUrl: "/ar" }));
  });
});
