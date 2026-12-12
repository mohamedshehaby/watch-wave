import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { mockConfirm } = vi.hoisted(() => ({ mockConfirm: vi.fn() }));
vi.mock("@/lib/authEmails", () => ({ confirmEmailVerification: mockConfirm }));

import VerifyPage, { generateMetadata } from "./page";

beforeEach(() => vi.clearAllMocks());

describe("/auth/verify", () => {
  it("confirms a good link", async () => {
    mockConfirm.mockResolvedValue(true);
    render(await VerifyPage({ searchParams: Promise.resolve({ token: "tok" }) }));
    expect(mockConfirm).toHaveBeenCalledWith("tok");
    expect(screen.getByText(/Your email is verified/)).toBeTruthy();
  });

  it("shows the invalid-link state for a bad or missing token", async () => {
    mockConfirm.mockResolvedValue(false);
    render(await VerifyPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/invalid or has expired/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to your account" }).getAttribute("href")).toBe("/profiles");
  });

  it("shows the invalid-link state, not a crash, when verification throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockConfirm.mockRejectedValue(new Error("db down"));
    render(await VerifyPage({ searchParams: Promise.resolve({ token: "tok" }) }));
    expect(screen.getByText(/invalid or has expired/)).toBeTruthy();
    err.mockRestore();
  });

  it("sends no referrer, so the token cannot leak to other sites, under a translated title", async () => {
    const metadata = await generateMetadata();
    expect(metadata.referrer).toBe("no-referrer");
    expect(metadata.title).toBe("Verify email | Watch Wave");
  });
});
