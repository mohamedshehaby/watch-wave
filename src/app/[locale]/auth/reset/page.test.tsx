import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/actions/passwordReset", () => ({ resetPassword: vi.fn() }));

import ResetPage, { generateMetadata } from "./page";

const TOKEN = "T".repeat(43);

describe("/auth/reset", () => {
  it.each([[{}], [{ token: "bogus" }], [{ token: ["a", "b"] }]])("shows a friendly invalid-link state for %j", async (params) => {
    render(await ResetPage({ searchParams: Promise.resolve(params) }));
    expect(screen.getByText(/invalid or has expired/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Request a new link" }).getAttribute("href")).toBe("/auth/forgot");
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("renders the form for a well-formed token without consuming it", async () => {
    render(await ResetPage({ searchParams: Promise.resolve({ token: TOKEN }) }));
    expect(screen.getByLabelText("New password")).toBeTruthy();
  });

  it("sends no referrer to other sites, so the token cannot leak, under a translated title", async () => {
    const metadata = await generateMetadata();
    // Not no-referrer, which would make the form's plain post carry `Origin: null` (see the page).
    expect(metadata.referrer).toBe("same-origin");
    expect(metadata.title).toBe("Reset password | Watch Wave");
  });
});
