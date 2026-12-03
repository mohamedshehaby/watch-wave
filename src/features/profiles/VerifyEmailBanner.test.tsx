import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockResend, mockRefresh } = vi.hoisted(() => ({ mockResend: vi.fn(), mockRefresh: vi.fn() }));
vi.mock("@/lib/actions/passwordReset", () => ({ resendVerification: mockResend }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

import VerifyEmailBanner from "./VerifyEmailBanner";

beforeEach(() => vi.clearAllMocks());

describe("VerifyEmailBanner", () => {
  it("asks the user to verify and resends on request", async () => {
    mockResend.mockResolvedValue({ sent: true });
    const user = userEvent.setup();
    render(<VerifyEmailBanner />);
    expect(screen.getByText("Verify your email")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Resend verification email" }));
    expect(await screen.findByText(/sent a new link/)).toBeTruthy();
    expect(mockResend).toHaveBeenCalledTimes(1);
  });

  it("refreshes (the page then redirects) when signed out meanwhile", async () => {
    mockResend.mockResolvedValue({ error: "unauthenticated" });
    const user = userEvent.setup();
    render(<VerifyEmailBanner />);
    await user.click(screen.getByRole("button", { name: "Resend verification email" }));
    await vi.waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it("shows a retry message when the action throws", async () => {
    mockResend.mockRejectedValue(new Error("network"));
    const user = userEvent.setup();
    render(<VerifyEmailBanner />);
    await user.click(screen.getByRole("button", { name: "Resend verification email" }));
    expect(await screen.findByText(/Could not send/)).toBeTruthy();
  });
});
