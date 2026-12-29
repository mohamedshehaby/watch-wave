import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const { mockUnsubscribe } = vi.hoisted(() => ({ mockUnsubscribe: vi.fn() }));
vi.mock("@/lib/actions/unsubscribe", () => ({ unsubscribeNewEpisodes: mockUnsubscribe }));

import UnsubscribeForm from "./UnsubscribeForm";

const LINK = { userId: "cku1p2x3y0000abcd1234efgh", signature: "S".repeat(43) };

beforeEach(() => vi.clearAllMocks());

describe("UnsubscribeForm", () => {
  it("shows one button and calls nothing until it is pressed", () => {
    render(<UnsubscribeForm link={LINK} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Stop these emails" })).toBeInTheDocument();
    expect(screen.getByText(/Stop the emails Watch Wave sends you when a new episode/)).toBeInTheDocument();
    expect(mockUnsubscribe).not.toHaveBeenCalled();
  });

  it("posts the link's id and signature, then says it is done and links to the preferences", async () => {
    mockUnsubscribe.mockResolvedValue({ status: "done" });
    render(<UnsubscribeForm link={LINK} />);
    await userEvent.click(screen.getByRole("button", { name: "Stop these emails" }));
    expect(await screen.findByText(/You will get no more of these emails\./)).toBeInTheDocument();
    const formData = mockUnsubscribe.mock.calls[0][1] as FormData;
    expect(formData.get("u")).toBe(LINK.userId);
    expect(formData.get("s")).toBe(LINK.signature);
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Open your preferences" }).getAttribute("href")).toBe("/profiles#preferences");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("server-renders a form that posts before hydration, not a dead javascript: URL", () => {
    // A server action as Next hands it to a client component (see ForgotPasswordForm.test.tsx).
    const serialize = () => ({ name: "$ACTION_ID_unsubscribe", method: "POST", encType: "multipart/form-data" });
    const reference = Object.assign(mockUnsubscribe, {
      $$FORM_ACTION: serialize,
      bind: () => Object.assign(() => {}, { $$FORM_ACTION: serialize }),
    });
    try {
      const html = renderToString(<UnsubscribeForm link={LINK} />);
      expect(html).not.toContain("javascript:");
      expect(html).toContain('name="$ACTION_ID_unsubscribe"');
      expect(html).toContain(`<input type="hidden" name="u" value="${LINK.userId}"/>`);
      expect(html).toContain(`<input type="hidden" name="s" value="${LINK.signature}"/>`);
    } finally {
      delete (reference as Partial<typeof reference>).$$FORM_ACTION;
      delete (reference as Partial<typeof reference>).bind;
    }
  });

  it("keeps the button and says so when the write failed", async () => {
    mockUnsubscribe.mockResolvedValue({ status: "failed" });
    render(<UnsubscribeForm link={LINK} />);
    await userEvent.click(screen.getByRole("button", { name: "Stop these emails" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That did not work. Try again.");
    expect(screen.getByRole("button", { name: "Stop these emails" })).toBeInTheDocument();
  });

  it.each([["a link the page refused", null, undefined], ["a link the action refused", LINK, { status: "invalid" }]])(
    "shows the generic line and no button for %s",
    async (_name, link, answer) => {
      mockUnsubscribe.mockResolvedValue(answer);
      render(<UnsubscribeForm link={link} />);
      if (link) await userEvent.click(screen.getByRole("button", { name: "Stop these emails" }));
      expect(await screen.findByText(/This link does not work\./)).toBeInTheDocument();
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.getByRole("link", { name: "Open your preferences" }).getAttribute("href")).toBe("/profiles#preferences");
    },
  );
});
