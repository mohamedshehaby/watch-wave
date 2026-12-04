import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ListsView from "@/features/lists/ListsView";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
const getCurrentUser = vi.fn();
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: () => getCurrentUser() }));
const getLists = vi.fn();
vi.mock("@/lib/actions/customLists", () => ({ getLists: () => getLists() }));
vi.mock("@/features/lists/NewListForm", () => ({ default: () => <form data-testid="new-list" /> }));

afterEach(() => vi.clearAllMocks());

describe("ListsView", () => {
  it("redirects to /auth when signed out, before reading lists", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(ListsView()).rejects.toThrow("REDIRECT:/auth");
    expect(getLists).not.toHaveBeenCalled();
  });

  it("renders the h1, the create form and a linked card per list", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getLists.mockResolvedValue([
      { id: "ca", name: "Weekend picks", itemCount: 12, posters: ["/a.jpg", null], shared: false },
      { id: "cb", name: "Horror", itemCount: 1, posters: [], shared: false },
    ]);
    render(await ListsView());
    expect(screen.getByRole("heading", { level: 1, name: "Your lists" })).toBeInTheDocument();
    expect(screen.getByTestId("new-list")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Weekend picks/ })).toHaveAttribute("href", "/lists/ca");
    expect(screen.getByRole("link", { name: /Horror/ })).toHaveAttribute("href", "/lists/cb");
    expect(screen.getByText("12 titles")).toBeInTheDocument();
    expect(screen.getByText("1 title")).toBeInTheDocument();
  });

  it("marks shared lists with a Shared chip, and only those", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getLists.mockResolvedValue([
      { id: "ca", name: "Weekend picks", itemCount: 2, posters: [], shared: true },
      { id: "cb", name: "Horror", itemCount: 1, posters: [], shared: false },
    ]);
    render(await ListsView());
    expect(screen.getByRole("link", { name: /Weekend picks/ })).toHaveTextContent("Shared");
    expect(screen.getByRole("link", { name: /Horror/ })).not.toHaveTextContent("Shared");
  });

  it("shows an empty state with no lists", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getLists.mockResolvedValue([]);
    render(await ListsView());
    expect(screen.getByText(/^No lists yet\./)).toBeInTheDocument();
  });
});
