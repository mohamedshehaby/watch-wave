import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { getLocale } from "next-intl/server";
import ListView from "@/features/lists/ListView";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
const getCurrentUser = vi.fn();
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: () => getCurrentUser() }));
const getListPage = vi.fn();
vi.mock("@/lib/actions/customLists", () => ({ getListPage: (...a: unknown[]) => getListPage(...a) }));
vi.mock("@/features/library/LibraryToolbar", () => ({
  default: (p: Record<string, unknown>) => <div data-testid="toolbar">{JSON.stringify(p)}</div>,
}));
vi.mock("@/features/lists/ListItemsGrid", () => ({
  default: ({ items, listId, titleOrder }: { items: unknown[]; listId: string; titleOrder?: boolean }) => (
    <div data-testid="grid" data-title-order={String(titleOrder ?? false)}>{`${listId}:${items.length}`}</div>
  ),
}));
vi.mock("@/features/lists/ListHeaderActions", () => ({
  default: ({ name }: { name: string }) => <div data-testid="actions">{name}</div>,
}));
vi.mock("@/features/lists/ShareListControl", () => ({
  default: ({ listId, name, token }: { listId: string; name: string; token: string | null }) => (
    <div data-testid="share">{`${listId}:${name}:${token}`}</div>
  ),
}));
vi.mock("@/components/Pagination", () => ({
  default: ({ total }: { total: number }) => <div data-testid="pagination">{total}</div>,
}));

const ID = "cjld2cjxh0000qzrmn831i7rn";
const row = { mediaType: "movie", tmdbId: 1 };
const page = (items: unknown[], total: number, shareToken: string | null = null) => ({
  list: { id: ID, name: "Weekend picks", shareToken },
  items,
  total,
  pageSize: 20,
});

afterEach(() => vi.clearAllMocks());

describe("ListView", () => {
  it("redirects to /auth when signed out, before reading the list", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(ListView({ id: ID, page: 1 })).rejects.toThrow("REDIRECT:/auth");
    expect(getListPage).not.toHaveBeenCalled();
  });

  it("calls notFound for an unknown or foreign list", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getListPage.mockResolvedValue(null);
    await expect(ListView({ id: ID, page: 1 })).rejects.toThrow("NOT_FOUND");
  });

  it("redirects a page past the end to the last page", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getListPage.mockResolvedValue(page([], 45));
    await expect(ListView({ id: ID, page: 9 })).rejects.toThrow(`REDIRECT:/lists/${ID}?page=3`);
  });

  it("renders the name as h1, the actions and the grid", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getListPage.mockResolvedValue(page([row, row], 2));
    render(await ListView({ id: ID, page: 1 }));
    expect(getListPage).toHaveBeenCalledWith(ID, 1, {}, "en");
    expect(screen.getByRole("heading", { level: 1, name: "Weekend picks" })).toBeInTheDocument();
    expect(screen.getByTestId("actions")).toHaveTextContent("Weekend picks");
    expect(screen.getByTestId("grid")).toHaveTextContent(`${ID}:2`);
    expect(screen.queryByTestId("pagination")).not.toBeInTheDocument();
  });

  it("reads in the page's own language, which title order follows", async () => {
    // English is also what the read makes of a missing locale: only another language shows the page passes its own.
    vi.mocked(getLocale).mockResolvedValueOnce("ar");
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getListPage.mockResolvedValue(page([row], 1));
    await ListView({ id: ID, page: 1, find: { sort: "title" } });
    expect(getListPage).toHaveBeenCalledWith(ID, 1, { sort: "title" }, "ar");
  });

  it.each([
    ["title order", { sort: "title" }, "true"],
    ["a search in title order", { q: "a", sort: "title" }, "true"],
    ["a search", { q: "a" }, "false"],
    ["oldest first", { sort: "oldest" }, "false"],
    ["no filter", {}, "false"],
  ] as const)("tells the grid when its page is in title order (%s)", async (_, find, expected) => {
    // A grid in title order must not store the names it shows (rememberShownTitles): paging would skip rows.
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getListPage.mockResolvedValue(page([row], 1));
    render(await ListView({ id: ID, page: 1, find }));
    expect(screen.getByTestId("grid").dataset.titleOrder).toBe(expected);
  });

  it("gives the share control the list's id, name and current share token", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getListPage.mockResolvedValue(page([row], 1));
    const { unmount } = render(await ListView({ id: ID, page: 1 }));
    expect(screen.getByTestId("share")).toHaveTextContent(`${ID}:Weekend picks:null`);
    unmount();
    getListPage.mockResolvedValue(page([row], 1, "t".repeat(43)));
    render(await ListView({ id: ID, page: 1 }));
    expect(screen.getByTestId("share")).toHaveTextContent(`${ID}:Weekend picks:${"t".repeat(43)}`);
  });

  it("paginates past 20 titles", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getListPage.mockResolvedValue(page([row], 45));
    render(await ListView({ id: ID, page: 1 }));
    expect(screen.getByTestId("pagination")).toHaveTextContent("3");
  });

  it("shows an empty state for an empty list", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getListPage.mockResolvedValue(page([], 0));
    render(await ListView({ id: ID, page: 1 }));
    expect(screen.getByText(/^This list is empty\./)).toBeInTheDocument();
    expect(screen.queryByTestId("grid")).not.toBeInTheDocument();
  });

  describe("find in the list", () => {
    const find = { q: "dune" };
    const toolbar = () => JSON.parse(screen.getByTestId("toolbar").textContent!);

    it("keeps the search when a page past the end redirects", async () => {
      getCurrentUser.mockResolvedValue({ id: "u1" });
      getListPage.mockResolvedValue(page([], 21));
      await expect(ListView({ id: ID, page: 9, find })).rejects.toThrow(`REDIRECT:/lists/${ID}?q=dune&page=2`);
    });

    it("leaves zero matches in a list with titles to the toolbar", async () => {
      getCurrentUser.mockResolvedValue({ id: "u1" });
      getListPage.mockImplementation(async (_id, _page, f) => (f?.q ? page([], 0) : page([row], 1)));
      render(await ListView({ id: ID, page: 1, find }));
      expect(toolbar()).toEqual({ target: { page: "list", id: ID }, find, matches: 0 });
      expect(screen.queryByTestId("grid")).not.toBeInTheDocument();
      expect(screen.queryByText(/^This list is empty/)).not.toBeInTheDocument();
    });

    it("shows the empty list, without a toolbar, once its last title is removed during a search", async () => {
      getCurrentUser.mockResolvedValue({ id: "u1" });
      getListPage.mockResolvedValue(page([], 0));
      render(await ListView({ id: ID, page: 1, find }));
      expect(screen.getByText(/^This list is empty/)).toBeInTheDocument();
      expect(screen.queryByTestId("toolbar")).not.toBeInTheDocument();
    });
  });
});
