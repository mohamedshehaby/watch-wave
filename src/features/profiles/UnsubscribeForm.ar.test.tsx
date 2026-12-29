import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

// The Arabic page: the same form with the Arabic messages (the setup file's mock is English).
const ar = (namespace: string) =>
  createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" });
vi.mock("next-intl", () => ({ useLocale: () => "ar", useTranslations: (namespace: string) => ar(namespace) }));
const { mockUnsubscribe } = vi.hoisted(() => ({ mockUnsubscribe: vi.fn() }));
vi.mock("@/lib/actions/unsubscribe", () => ({ unsubscribeNewEpisodes: mockUnsubscribe }));

import UnsubscribeForm from "./UnsubscribeForm";

describe("the unsubscribe form in Arabic", () => {
  it("asks, confirms and refuses in Arabic", async () => {
    mockUnsubscribe.mockResolvedValue({ status: "done" });
    const { unmount } = render(<UnsubscribeForm link={{ userId: "cku1p2x3y0000abcd1234efgh", signature: "S".repeat(43) }} />);
    expect(screen.getByText(/عند عرض حلقة جديدة من مسلسل تتابعه؟/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "إيقاف هذه الرسائل" }));
    expect(await screen.findByText(/لن تصلك هذه الرسائل بعد الآن\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "فتح التفضيلات" })).toBeInTheDocument();
    unmount();

    render(<UnsubscribeForm link={null} />);
    // It names the switch by its label on the account page.
    expect(screen.getByText(/هذا الرابط لا يعمل\./).textContent).toContain(messages.ar.account.client.preferences.emailNewEpisodes.label);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
