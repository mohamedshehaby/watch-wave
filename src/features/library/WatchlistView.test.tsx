import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import WatchlistView from "@/features/library/WatchlistView";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const getCurrentUser = vi.fn();
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: () => getCurrentUser() }));
const getWatchStatusPage = vi.fn();
const getWatchStatusCounts = vi.fn();
vi.mock("@/lib/actions/watchStatus", () => ({
  getWatchStatusPage: (...a: unknown[]) => getWatchStatusPage(...a),
  getWatchStatusCounts: () => getWatchStatusCounts(),
}));
const getRatingMap = vi.fn();
const getRatingsPage = vi.fn();
vi.mock("@/lib/actions/ratings", () => ({
  getRatingMap: () => getRatingMap(),
  getRatingsPage: (...a: unknown[]) => getRatingsPage(...a),
}));
vi.mock("@/features/ratings/RatedGrid", () => ({
  default: ({ rows }: { rows: unknown[] }) => <div data-testid="rated-grid">{rows.length}</div>,
}));
vi.mock("@/features/library/WatchStatusGrid", () => ({
  default: ({ items }: { items: unknown[] }) => <div data-testid="grid">{items.length}</div>,
}));
vi.mock("@/features/library/WatchlistTabBar", () => ({
  default: (p: { tab: string; counts: unknown }) => (
    <div data-testid="tabs">{JSON.stringify({ tab: p.tab, counts: p.counts })}</div>
  ),
}));
vi.mock("@/components/Pagination", () => ({
  default: ({ total }: { total: number }) => <div data-testid="pagination">{total}</div>,
}));

const row = { mediaType: "movie", tmdbId: 1 };
const setup = (page: { items: unknown[]; total: number; pageSize: number }, counts = { watchlist: 0, watched: 0 }) => {
  getCurrentUser.mockResolvedValue({ id: "u1" });
  getWatchStatusCounts.mockResolvedValue(counts);
  getWatchStatusPage.mockResolvedValue(page);
  getRatingMap.mockResolvedValue({});
};

afterEach(() => vi.clearAllMocks());

describe("WatchlistView", () => {
  it("rated tab reads one page of ratings, hands its rows to the grid and counts every rating", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getWatchStatusCounts.mockResolvedValue({ watchlist: 1, watched: 2 });
    getRatingsPage.mockResolvedValue({ items: [row, { mediaType: "tv", tmdbId: 2 }], total: 2, pageSize: 20 });
    render(await WatchlistView({ tab: "rated", page: 1 }));
    expect(getRatingsPage).toHaveBeenCalledTimes(1);
    expect(getRatingsPage).toHaveBeenCalledWith(1);
    expect(getRatingMap).not.toHaveBeenCalled();
    expect(screen.getByTestId("rated-grid")).toHaveTextContent("2");
    expect(screen.getByTestId("tabs").textContent).toContain('"rated":2');
    expect(screen.queryByTestId("pagination")).not.toBeInTheDocument();
  });

  it("redirects to /auth when signed out, before reading any status", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(WatchlistView({ tab: "watchlist", page: 1 })).rejects.toThrow("REDIRECT:/auth");
    expect(getWatchStatusPage).not.toHaveBeenCalled();
    expect(getWatchStatusCounts).not.toHaveBeenCalled();
  });

  it("renders the h1, the tabs with both counts, and the grid", async () => {
    setup({ items: [row, row], total: 12, pageSize: 20 }, { watchlist: 12, watched: 48 });
    render(await WatchlistView({ tab: "watchlist", page: 1 }));
    expect(screen.getByRole("heading", { level: 1, name: "Watchlist" })).toBeInTheDocument();
    expect(screen.getByTestId("tabs").textContent).toContain('"watchlist":12');
    expect(screen.getByTestId("tabs").textContent).toContain('"watched":48');
    expect(screen.getByTestId("grid")).toHaveTextContent("2");
    expect(getWatchStatusPage).toHaveBeenCalledWith("watchlist", 1);
    expect(screen.queryByTestId("pagination")).not.toBeInTheDocument();
  });

  it("shows the active tab's empty state and no grid when it has no rows", async () => {
    setup({ items: [], total: 0, pageSize: 20 });
    render(await WatchlistView({ tab: "watched", page: 1 }));
    expect(screen.getByText("Nothing marked as watched yet.")).toBeInTheDocument();
    expect(screen.queryByTestId("grid")).not.toBeInTheDocument();
  });

  it("shows the watchlist empty state", async () => {
    setup({ items: [], total: 0, pageSize: 20 });
    render(await WatchlistView({ tab: "watchlist", page: 1 }));
    expect(screen.getByText(/^Your watchlist is empty\./)).toBeInTheDocument();
  });

  it("paginates with the page count when the tab has more than one page", async () => {
    setup({ items: [row], total: 45, pageSize: 20 });
    render(await WatchlistView({ tab: "watchlist", page: 1 }));
    expect(screen.getByTestId("pagination")).toHaveTextContent("3");
  });

  it("redirects to the tab's last page when the page is past the end", async () => {
    setup({ items: [], total: 45, pageSize: 20 });
    await expect(WatchlistView({ tab: "watched", page: 99 })).rejects.toThrow(
      "REDIRECT:/watchlist?tab=watched&page=3",
    );
  });

  it("does not redirect an empty tab; it shows the empty state", async () => {
    setup({ items: [], total: 0, pageSize: 20 });
    render(await WatchlistView({ tab: "watched", page: 5 }));
    expect(screen.getByText("Nothing marked as watched yet.")).toBeInTheDocument();
  });

  it("renders RatedGrid and no status grid on tab=rated", async () => {
    setup({ items: [], total: 0, pageSize: 20 });
    getRatingsPage.mockResolvedValue({ items: [row], total: 1, pageSize: 20 });
    render(await WatchlistView({ tab: "rated", page: 1 }));
    expect(screen.getByTestId("rated-grid")).toBeInTheDocument();
    expect(screen.queryByTestId("grid")).not.toBeInTheDocument();
    expect(getWatchStatusPage).not.toHaveBeenCalled();
    expect(screen.getByTestId("tabs").textContent).toContain('"rated":1');
  });

  it("paginates the rated tab and counts the ratings past this page", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getWatchStatusCounts.mockResolvedValue({ watchlist: 0, watched: 0 });
    getRatingsPage.mockResolvedValue({ items: [row], total: 41, pageSize: 20 });
    render(await WatchlistView({ tab: "rated", page: 3 }));
    expect(getRatingsPage).toHaveBeenCalledWith(3);
    expect(screen.getByTestId("pagination")).toHaveTextContent("3");
    expect(screen.getByTestId("tabs").textContent).toContain('"rated":41');
  });

  it("redirects the rated tab to its last page when the page is past the end", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getWatchStatusCounts.mockResolvedValue({ watchlist: 0, watched: 0 });
    getRatingsPage.mockResolvedValue({ items: [], total: 41, pageSize: 20 });
    await expect(WatchlistView({ tab: "rated", page: 9 })).rejects.toThrow(
      "REDIRECT:/watchlist?tab=rated&page=3",
    );
  });

  it("shows the rated empty state with no pagination when nothing is rated, on any page", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    getWatchStatusCounts.mockResolvedValue({ watchlist: 0, watched: 0 });
    getRatingsPage.mockResolvedValue({ items: [], total: 0, pageSize: 20 });
    render(await WatchlistView({ tab: "rated", page: 4 }));
    expect(screen.getByTestId("rated-grid")).toHaveTextContent("0");
    expect(screen.queryByTestId("pagination")).not.toBeInTheDocument();
  });
});
