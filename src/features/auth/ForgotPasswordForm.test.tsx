import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const { mockRequest } = vi.hoisted(() => ({ mockRequest: vi.fn() }));
vi.mock("@/lib/actions/passwordReset", () => ({ requestPasswordReset: mockRequest }));

import ForgotPasswordForm from "./ForgotPasswordForm";

beforeEach(() => vi.clearAllMocks());

describe("ForgotPasswordForm", () => {
  it("submits the email and shows only the generic confirmation", async () => {
    mockRequest.mockResolvedValue({ sent: true });
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByText(/If an account exists for that address, we sent an email/)).toBeTruthy();
    const formData = mockRequest.mock.calls[0][1] as FormData;
    expect(formData.get("email")).toBe("ada@example.com");
    // The page's language goes with it, for the email, as a form field: the action takes no third argument.
    expect(formData.get("locale")).toBe("en");
    expect(mockRequest.mock.calls[0]).toHaveLength(2);
  });

  it("server-renders a form that posts before hydration, not a dead javascript: URL", () => {
    // A server action as Next hands it to a client component: a reference that can serialize itself
    // into a plain form post. A client closure around it cannot, so React renders `action="javascript:…"`.
    const serialize = () => ({ name: "$ACTION_ID_reset", method: "POST", encType: "multipart/form-data" });
    const reference = Object.assign(mockRequest, {
      $$FORM_ACTION: serialize,
      bind: () => Object.assign(() => {}, { $$FORM_ACTION: serialize }),
    });
    try {
      const html = renderToString(<ForgotPasswordForm />);
      expect(html).not.toContain("javascript:");
      expect(html).toContain('name="$ACTION_ID_reset"');
      expect(html).toMatch(/<input type="hidden" name="locale" value="en"\/>/);
    } finally {
      delete (reference as Partial<typeof reference>).$$FORM_ACTION;
      delete (reference as Partial<typeof reference>).bind;
    }
  });

  it("shows a validation error from the action", async () => {
    mockRequest.mockResolvedValue({ error: "emailInvalid" });
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText("Email"), "x@y");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByText("Email must be a valid email address")).toBeTruthy();
  });

  it("names the email field's purpose for the browser", () => {
    render(<ForgotPasswordForm />);
    expect(screen.getByLabelText("Email").getAttribute("autocomplete")).toBe("email");
  });
});
