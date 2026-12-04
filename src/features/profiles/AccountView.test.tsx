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
vi.mock("@/features/profiles/AccountNameForm", () => ({ default: () => null }));
vi.mock("@/features/profiles/AccountDangerZone", () => ({ default: () => null }));
vi.mock("@/features/profiles/VerifyEmailBanner", () => ({ default: () => null }));

describe("AccountView", () => {
  it("links to the stats page next to the library counts", async () => {
    render(await AccountView());
    expect(screen.getByRole("link", { name: "See your stats" })).toHaveAttribute("href", "/stats");
  });
});
