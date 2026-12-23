import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import AccountView from "@/features/profiles/AccountView";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/queries/apiAuth", () => ({
  getCurrentUser: async () => ({
    id: "u1",
    name: "Ada",
    email: "ada@example.com",
    hasPassword: false,
    watchRegion: "GB",
    watchProviderIds: [8],
  }),
}));
vi.mock("@/lib/actions/account", () => ({
  getLibraryCounts: async () => ({ favorites: 1, watchlist: 2, watched: 3, ratings: 4 }),
}));
vi.mock("@/features/profiles/AccountNameForm", () => ({ default: () => <div data-testid="name-form">name form</div> }));
vi.mock("@/features/profiles/AccountDangerZone", () => ({ default: () => <div data-testid="danger-zone">danger zone</div> }));
vi.mock("@/features/profiles/WhereToWatchSettings", () => ({
  default: ({ user }: { user: { watchRegion: string | null; watchProviderIds: number[] } }) => (
    <div data-testid="where-to-watch">{JSON.stringify([user.watchRegion, user.watchProviderIds])}</div>
  ),
}));
vi.mock("@/features/profiles/PreferencesSection", () => ({ default: () => <div data-testid="preferences">preferences</div> }));
vi.mock("@/features/profiles/PublicProfileSection", () => ({ default: () => <div data-testid="public-profile">public profile</div> }));
vi.mock("@/features/profiles/SecuritySection", () => ({
  default: (props: { email: string; hasPassword: boolean }) => <div data-testid="security">{JSON.stringify(props)}</div>,
}));
vi.mock("@/features/profiles/ExportButton", () => ({ default: () => <button type="button">Download your data</button> }));
vi.mock("@/features/profiles/VerifyEmailBanner", () => ({ default: () => null }));

describe("AccountView", () => {
  it("links to the stats page next to the library counts", async () => {
    render(await AccountView());
    expect(screen.getByRole("link", { name: "See your stats" })).toHaveAttribute("href", "/stats");
  });

  it("puts the where-to-watch settings, with the user's prefs, between the name form and the danger zone", async () => {
    render(await AccountView());
    const order = ["name-form", "where-to-watch", "danger-zone"].map((id) => screen.getByTestId(id));
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("where-to-watch")).toHaveTextContent('["GB",[8]]');
  });

  it("puts the security section, told who the user is and whether they have a password, between where-to-watch and Your data", async () => {
    render(await AccountView());
    const security = screen.getByTestId("security");
    expect(security).toHaveTextContent('{"email":"ada@example.com","hasPassword":false}');
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(screen.getByTestId("where-to-watch"), security)).toBe(true);
    expect(follows(security, screen.getByRole("region", { name: "Your data" }))).toBe(true);
  });

  it("puts the preferences section between where-to-watch and security", async () => {
    render(await AccountView());
    const order = ["where-to-watch", "preferences", "security"].map((id) => screen.getByTestId(id));
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the public profile section between preferences and security", async () => {
    render(await AccountView());
    const order = ["preferences", "public-profile", "security"].map((id) => screen.getByTestId(id));
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("has a Your data section, between the name form and the danger zone, to import and to download", async () => {
    render(await AccountView());
    const section = screen.getByRole("region", { name: "Your data" });
    expect(screen.getByRole("link", { name: "Import from IMDb, Letterboxd or Trakt" })).toHaveAttribute("href", "/import");
    expect(section).toContainElement(screen.getByRole("link", { name: "Import from IMDb, Letterboxd or Trakt" }));
    expect(section).toContainElement(screen.getByRole("button", { name: "Download your data" }));
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(screen.getByText("name form"), section)).toBe(true);
    expect(follows(section, screen.getByText("danger zone"))).toBe(true);
  });

  it("has a section menu linking to every section, the danger zone included", async () => {
    render(await AccountView());
    const nav = screen.getByRole("navigation", { name: "Account sections" });
    const hrefs = within(nav)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["#profile", "#where-to-watch", "#preferences", "#public-profile", "#security", "#your-data", "#danger-zone"]);
    expect(screen.getByRole("heading", { level: 2, name: "Danger zone" })).toHaveAttribute("id", "danger-zone");
    expect(screen.getByRole("region", { name: "Danger zone" })).toContainElement(screen.getByTestId("danger-zone"));
  });
});
