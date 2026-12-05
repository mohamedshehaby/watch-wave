import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import AccountView from "@/features/profiles/AccountView";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/queries/apiAuth", () => ({
  getCurrentUser: async () => ({ id: "u1", name: "Ada", email: "ada@example.com", hasPassword: false }),
}));
vi.mock("@/lib/actions/account", () => ({
  getLibraryCounts: async () => ({ favorites: 1, watchlist: 2, watched: 3, ratings: 4 }),
}));
vi.mock("@/features/profiles/AccountNameForm", () => ({ default: () => <p>name form</p> }));
vi.mock("@/features/profiles/AccountDangerZone", () => ({ default: () => <p>danger zone</p> }));
vi.mock("@/features/profiles/ExportButton", () => ({ default: () => <button type="button">Download your data</button> }));
vi.mock("@/features/profiles/VerifyEmailBanner", () => ({ default: () => null }));

describe("AccountView", () => {
  it("links to the stats page next to the library counts", async () => {
    render(await AccountView());
    expect(screen.getByRole("link", { name: "See your stats" })).toHaveAttribute("href", "/stats");
  });

  it("has a Your data section, between the name form and the danger zone, to import and to download", async () => {
    render(await AccountView());
    const section = screen.getByRole("region", { name: "Your data" });
    expect(screen.getByRole("link", { name: "Import from IMDb or Letterboxd" })).toHaveAttribute("href", "/import");
    expect(section).toContainElement(screen.getByRole("link", { name: "Import from IMDb or Letterboxd" }));
    expect(section).toContainElement(screen.getByRole("button", { name: "Download your data" }));
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(screen.getByText("name form"), section)).toBe(true);
    expect(follows(section, screen.getByText("danger zone"))).toBe(true);
  });
});
