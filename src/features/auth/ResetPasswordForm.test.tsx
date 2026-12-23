import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockReset } = vi.hoisted(() => ({ mockReset: vi.fn() }));
vi.mock("@/lib/actions/passwordReset", () => ({ resetPassword: mockReset }));

import ResetPasswordForm from "./ResetPasswordForm";

const TOKEN = "T".repeat(43);

async function submit(password = "a-new-password") {
  const user = userEvent.setup();
  render(<ResetPasswordForm token={TOKEN} />);
  await user.type(screen.getByLabelText("New password"), password);
  await user.click(screen.getByRole("button", { name: "Set new password" }));
}

beforeEach(() => vi.clearAllMocks());

describe("ResetPasswordForm", () => {
  it("posts the token from a hidden field with the new password, then links to sign in", async () => {
    mockReset.mockResolvedValue({ done: true, errors: {} });
    await submit();
    expect(await screen.findByText(/Your password was updated/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/auth");
    const data = mockReset.mock.calls[0][1] as FormData;
    expect(data.get("token")).toBe(TOKEN);
    expect(data.get("password")).toBe("a-new-password");
    // The page's language rides along for the "password changed" email: the action has no page.
    expect(data.get("locale")).toBe("en");
  });

  it("shows an expired-link error with a way to request a new one", async () => {
    mockReset.mockResolvedValue({ errors: { _form: ["invalidLink"] } });
    await submit();
    expect(await screen.findByText(/This reset link is invalid or has expired\. Request a new one\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Request a new link" }).getAttribute("href")).toBe("/auth/forgot");
  });

  it("shows the generic failure for the failed code", async () => {
    mockReset.mockResolvedValue({ errors: { _form: ["failed"] } });
    await submit();
    expect(await screen.findByText(/Could not reset your password\. Please try again\./)).toBeTruthy();
  });

  it("shows the password rule error", async () => {
    mockReset.mockResolvedValue({ errors: { password: ["passwordTooShort"] } });
    await submit("short");
    expect(await screen.findByText("Password must be at least 8 characters long")).toBeTruthy();
  });
});
