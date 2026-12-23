import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { mockGetCurrentUser } = vi.hoisted(() => ({ mockGetCurrentUser: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: mockGetCurrentUser }));
vi.mock("@/features/import/ImportFlow", () => ({ default: () => <p>import flow</p> }));
vi.mock("@/features/profiles/ExportButton", () => ({ default: () => <button type="button">Download your data</button> }));

import ImportView from "./ImportView";

describe("ImportView", () => {
  it("sends a signed-out visitor to sign in", async () => {
    mockGetCurrentUser.mockResolvedValue(null);
    await expect(ImportView()).rejects.toThrow("REDIRECT:/auth");
  });

  it("explains the import, offers a download first, and says where to get the files", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u1", name: "Ada", email: "ada@example.com", hasPassword: true });
    render(await ImportView());
    expect(screen.getByRole("heading", { level: 1, name: "Import your library" })).toBeInTheDocument();
    expect(screen.getByText(/Importing never removes anything, and a title you've already rated here keeps your rating\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download your data" })).toBeInTheDocument();
    expect(screen.getByText(/and\s+together\./)).toHaveTextContent("ratings.csv, watched.csv and watchlist.csv");
    const trakt = screen.getByText(/choose the JSON files/);
    expect(trakt).toHaveTextContent("Trakt: export your data from Settings, unzip it");
    expect(trakt).toHaveTextContent("A series in a Trakt watched file is marked Watched as a whole; its episodes aren't imported.");
    expect(screen.getByText("import flow")).toBeInTheDocument();
  });
});
