import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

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
    expect((mockRequest.mock.calls[0][1] as FormData).get("email")).toBe("ada@example.com");
    // The page's language goes with it, for the email.
    expect(mockRequest.mock.calls[0][2]).toBe("en");
  });

  it("shows a validation error from the action", async () => {
    mockRequest.mockResolvedValue({ error: "emailInvalid" });
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText("Email"), "x@y");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByText("Email must be a valid email address")).toBeTruthy();
  });
});
