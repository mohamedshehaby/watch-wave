import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { getLocale } from "next-intl/server";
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
const getWatchlistHead = vi.fn();
vi.mock("@/lib/actions/watchStatus", () => ({
  getWatchStatusPage: (...a: unknown[]) => getWatchStatusPage(...a),
  getWatchStatusCounts: () => getWatchStatusCounts(),
  getWatchlistHead: (...a: unknown[]) => getWatchlistHead(...a),
}));
const getWhereToWatch = vi.fn();
vi.mock("@/lib/tmdb/providers", () => ({ getWhereToWatch: (...a: unknown[]) => getWhereToWatch(...a) }));
vi.mock("@/features/media/ServicesToggle", () => ({
  default: (p: Record<string, unknown>) => <div data-testid="services-toggle">{JSON.stringify(p)}</div>,
}));
const getRatingMap = vi.fn();
const getRatingsPage = vi.fn();
vi.mock("@/lib/actions/ratings", () => ({
  getRatingMap: () => getRatingMap(),
  getRatingsPage: (...a: unknown[]) => getRatingsPage(...a),
}));
vi.mock("@/features/library/LibraryToolbar", () => ({
  default: (p: Record<string, unknown>) => <div data-testid="toolbar">{JSON.stringify(p)}</div>,
}));
vi.mock("@/features/ratings/RatedGrid", () => ({
  default: ({ rows, titleOrder }: { rows: unknown[]; titleOrder?: boolean }) => (
    <div data-testid="rated-grid" data-title-order={String(titleOrder ?? false)}>
      {rows.length}
    </div>
  ),
}));
vi.mock("@/features/library/WatchStatusGrid", () => ({
  default: ({ items, prefs, titleOrder }: { items: { tmdbId?: number }[]; prefs?: unknown; titleOrder?: boolean }) => (
    <div
      data-testid="grid"
      data-prefs={JSON.stringify(prefs ?? null)}
      data-ids={items.map((i) => i.tmdbId).join(",")}
      data-title-order={String(titleOrder ?? false)}
    >
      {items.length}
    </div>
  ),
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
    expect(getRatingsPage).toHaveBeenCalledWith(1, {}, "en");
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
    expect(getWatchStatusPage).toHaveBeenCalledWith("watchlist", 1, {}, "en");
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
    expect(getRatingsPage).toHaveBeenCalledWith(3, {}, "en");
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

  it("reads every tab in the page's own language, which title order follows", async () => {
    // Every other test here runs in English, which is also what a read makes of a missing locale: only another
    // language shows that the page passes its own.
    const find = { sort: "title" } as const;
    setup({ items: [row], total: 1, pageSize: 20 }, { watchlist: 1, watched: 0 });
    vi.mocked(getLocale).mockResolvedValueOnce("ar");
    await WatchlistView({ tab: "watched", page: 1, find });
    expect(getWatchStatusPage).toHaveBeenCalledWith("watched", 1, find, "ar");

    getRatingsPage.mockResolvedValue({ items: [row], total: 1, pageSize: 20 });
    vi.mocked(getLocale).mockResolvedValueOnce("ar");
    await WatchlistView({ tab: "rated", page: 1, find });
    expect(getRatingsPage).toHaveBeenCalledWith(1, find, "ar");

    getCurrentUser.mockResolvedValue({ id: "u1", watchRegion: "GB", watchProviderIds: [8] });
    getWatchlistHead.mockResolvedValue([]);
    vi.mocked(getLocale).mockResolvedValueOnce("ar");
    await WatchlistView({ tab: "watchlist", page: 1, services: "mine", find });
    expect(getWatchlistHead).toHaveBeenCalledWith(200, find, "ar");
  });

  it.each([
    ["title order", { sort: "title" }, "true"],
    ["a search in title order", { q: "a", sort: "title" }, "true"],
    ["a search", { q: "a" }, "false"],
    ["oldest first", { sort: "oldest" }, "false"],
    ["no filter", {}, "false"],
  ] as const)("tells every grid when its page is in title order (%s)", async (_, find, expected) => {
    // A grid in title order must not store the names it shows (rememberShownTitles): paging would skip rows.
    const titleOrder = (testId: string) => screen.getByTestId(testId).dataset.titleOrder;
    setup({ items: [row], total: 1, pageSize: 20 }, { watchlist: 1, watched: 1 });
    const watched = render(await WatchlistView({ tab: "watched", page: 1, find }));
    expect(titleOrder("grid")).toBe(expected);
    watched.unmount();

    getRatingsPage.mockResolvedValue({ items: [row], total: 1, pageSize: 20 });
    const rated = render(await WatchlistView({ tab: "rated", page: 1, find }));
    expect(titleOrder("rated-grid")).toBe(expected);
    rated.unmount();

    // "On my services" pages the scanned head, which is read in the same order.
    getCurrentUser.mockResolvedValue({ id: "u1", watchRegion: "GB", watchProviderIds: [8] });
    getWatchlistHead.mockResolvedValue([row]);
    getWhereToWatch.mockResolvedValue({
      providers: { link: null, flatrate: [], rent: [], buy: [] },
      yours: [{ id: 8, name: "Netflix", logoPath: null, priority: 1 }],
    });
    render(await WatchlistView({ tab: "watchlist", page: 1, services: "mine", find }));
    expect(titleOrder("grid")).toBe(expected);
  });

  describe("On my services", () => {
    const withServices = { id: "u1", watchRegion: "GB", watchProviderIds: [8] };
    const prefs = { region: "GB", providerIds: [8] };
    const toggle = () => JSON.parse(screen.getByTestId("services-toggle").textContent!);
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ mediaType: "movie", tmdbId: i + 1 }));
    const offers = (matching: (id: number) => boolean) =>
      getWhereToWatch.mockImplementation(async (_type: string, id: number) => ({
        providers: { link: null, flatrate: [], rent: [], buy: [] },
        yours: matching(id) ? [{ id: 8, name: "Netflix", logoPath: null, priority: 1 }] : [],
      }));

    it("offers the switch, off, and badges the page when the user has services", async () => {
      setup({ items: [row], total: 12, pageSize: 20 }, { watchlist: 12, watched: 0 });
      getCurrentUser.mockResolvedValue(withServices);
      render(await WatchlistView({ tab: "watchlist", page: 1 }));
      expect(toggle()).toEqual({ on: false, onHref: "/watchlist?services=mine", offHref: "/watchlist", hasServices: true });
      expect(JSON.parse(screen.getByTestId("grid").dataset.prefs!)).toEqual(prefs);
      expect(getWatchlistHead).not.toHaveBeenCalled();
      expect(screen.getByRole("link", { name: "Pick for me" })).toHaveAttribute("href", "/pick");
    });

    it("offers the settings link instead without services, and ignores services=mine", async () => {
      setup({ items: [row], total: 12, pageSize: 20 }, { watchlist: 12, watched: 0 });
      render(await WatchlistView({ tab: "watchlist", page: 1, services: "mine" }));
      expect(toggle()).toMatchObject({ on: false, hasServices: false });
      expect(getWatchStatusPage).toHaveBeenCalledWith("watchlist", 1, {}, "en");
      expect(getWatchlistHead).not.toHaveBeenCalled();
      expect(JSON.parse(screen.getByTestId("grid").dataset.prefs!)).toBeNull();
    });

    it("leaves the Watched tab alone: no switch, no badges", async () => {
      setup({ items: [row], total: 1, pageSize: 20 });
      getCurrentUser.mockResolvedValue(withServices);
      render(await WatchlistView({ tab: "watched", page: 1, services: "mine" }));
      expect(screen.queryByTestId("services-toggle")).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Pick for me" })).not.toBeInTheDocument();
      expect(JSON.parse(screen.getByTestId("grid").dataset.prefs!)).toBeNull();
    });

    it("on: scans the newest 200, keeps the titles on the user's services and counts them", async () => {
      setup({ items: [], total: 0, pageSize: 20 }, { watchlist: 87, watched: 0 });
      getCurrentUser.mockResolvedValue(withServices);
      getWatchlistHead.mockResolvedValue(rows(5));
      offers((id) => id % 2 === 1);
      render(await WatchlistView({ tab: "watchlist", page: 1, services: "mine" }));
      expect(getWatchlistHead).toHaveBeenCalledWith(200, {}, "en");
      expect(getWatchStatusPage).not.toHaveBeenCalled();
      expect(getWhereToWatch).toHaveBeenCalledWith("movie", 1, prefs);
      expect(screen.getByTestId("grid").dataset.ids).toBe("1,3,5");
      expect(screen.getByText("3 of your 87 titles")).toBeInTheDocument();
      expect(toggle()).toMatchObject({ on: true, offHref: "/watchlist", hasServices: true });
      expect(screen.getByRole("link", { name: "Pick for me" })).toHaveAttribute("href", "/pick?services=mine");
      expect(screen.getByTestId("tabs").textContent).toContain('"watchlist":87');
    });

    it("on: says when it only looked at the newest 200", async () => {
      setup({ items: [], total: 0, pageSize: 20 }, { watchlist: 250, watched: 0 });
      getCurrentUser.mockResolvedValue(withServices);
      getWatchlistHead.mockResolvedValue(rows(3));
      offers(() => true);
      render(await WatchlistView({ tab: "watchlist", page: 1, services: "mine" }));
      expect(screen.getByText("3 among your 200 most recently added titles")).toBeInTheDocument();
    });

    it("on: leaves out a title whose providers lookup failed", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      setup({ items: [], total: 0, pageSize: 20 }, { watchlist: 2, watched: 0 });
      getCurrentUser.mockResolvedValue(withServices);
      getWatchlistHead.mockResolvedValue(rows(2));
      getWhereToWatch.mockImplementation(async (_type: string, id: number) => {
        if (id === 1) throw new Error("tmdb down");
        return { providers: { link: null, flatrate: [], rent: [], buy: [] }, yours: [{ id: 8, name: "Netflix", logoPath: null, priority: 1 }] };
      });
      render(await WatchlistView({ tab: "watchlist", page: 1, services: "mine" }));
      expect(screen.getByTestId("grid").dataset.ids).toBe("2");
    });

    it("on: says so when nothing matches", async () => {
      setup({ items: [], total: 0, pageSize: 20 }, { watchlist: 2, watched: 0 });
      getCurrentUser.mockResolvedValue(withServices);
      getWatchlistHead.mockResolvedValue(rows(2));
      offers(() => false);
      render(await WatchlistView({ tab: "watchlist", page: 1, services: "mine" }));
      expect(screen.getByText("None of your watchlist titles are on your services.")).toBeInTheDocument();
      expect(screen.queryByTestId("grid")).not.toBeInTheDocument();
    });

    it("on: pages the matches and sends a page past the end to the last one", async () => {
      setup({ items: [], total: 0, pageSize: 20 }, { watchlist: 45, watched: 0 });
      getCurrentUser.mockResolvedValue(withServices);
      getWatchlistHead.mockResolvedValue(rows(45));
      offers(() => true);
      render(await WatchlistView({ tab: "watchlist", page: 3, services: "mine" }));
      expect(screen.getByTestId("grid").dataset.ids).toBe("41,42,43,44,45");
      expect(screen.getByTestId("pagination")).toHaveTextContent("3");
      await expect(WatchlistView({ tab: "watchlist", page: 9, services: "mine" })).rejects.toThrow(
        "REDIRECT:/watchlist?services=mine&page=3",
      );
    });
  });

  describe("find in the library", () => {
    const toolbar = () => JSON.parse(screen.getByTestId("toolbar").textContent!);
    const withServices = { id: "u1", watchRegion: "GB", watchProviderIds: [8] };
    const find = { q: "dune", type: "movie", sort: "title" } as const;

    it("passes the search to the page read and the match count to the toolbar; tab counts stay whole", async () => {
      setup({ items: [row], total: 1, pageSize: 20 }, { watchlist: 12, watched: 48 });
      render(await WatchlistView({ tab: "watched", page: 1, find }));
      expect(getWatchStatusPage).toHaveBeenCalledWith("watched", 1, find, "en");
      expect(toolbar()).toEqual({ target: { page: "watchlist", tab: "watched" }, find, matches: 1 });
      expect(screen.getByTestId("tabs").textContent).toContain('"watched":48');
    });

    it("hides the toolbar when the tab is empty, even with a search in the URL", async () => {
      setup({ items: [], total: 0, pageSize: 20 }, { watchlist: 0, watched: 3 });
      render(await WatchlistView({ tab: "watchlist", page: 1, find }));
      expect(screen.queryByTestId("toolbar")).not.toBeInTheDocument();
      expect(screen.getByText(/^Your watchlist is empty\./)).toBeInTheDocument();
    });

    it("leaves zero matches to the toolbar: no empty-tab text, no grid", async () => {
      setup({ items: [], total: 0, pageSize: 20 }, { watchlist: 5, watched: 0 });
      render(await WatchlistView({ tab: "watchlist", page: 1, find }));
      expect(toolbar().matches).toBe(0);
      expect(screen.queryByText(/^Your watchlist is empty\./)).not.toBeInTheDocument();
      expect(screen.queryByTestId("grid")).not.toBeInTheDocument();
    });

    it("keeps the search when a page past the end redirects", async () => {
      setup({ items: [], total: 21, pageSize: 20 }, { watchlist: 50, watched: 0 });
      await expect(WatchlistView({ tab: "watchlist", page: 9, find })).rejects.toThrow(
        "REDIRECT:/watchlist?q=dune&type=movie&sort=title&page=2",
      );
    });

    it("rated: counts every rating in the tab and only the matches in the toolbar", async () => {
      setup({ items: [], total: 0, pageSize: 20 });
      getRatingMap.mockResolvedValue({ "movie:1": 8, "tv:2": 7 });
      getRatingsPage.mockResolvedValue({ items: [row], total: 1, pageSize: 20 });
      render(await WatchlistView({ tab: "rated", page: 1, find: { q: "x", sort: "rating" } }));
      expect(getRatingsPage).toHaveBeenCalledWith(1, { q: "x", sort: "rating" }, "en");
      expect(screen.getByTestId("tabs").textContent).toContain('"rated":2');
      expect(toolbar().matches).toBe(1);
    });

    it("rated: zero matches shows no grid, whose empty text would be false", async () => {
      setup({ items: [], total: 0, pageSize: 20 });
      getRatingMap.mockResolvedValue({ "movie:1": 8 });
      getRatingsPage.mockResolvedValue({ items: [], total: 0, pageSize: 20 });
      render(await WatchlistView({ tab: "rated", page: 1, find: { q: "x" } }));
      expect(toolbar().matches).toBe(0);
      expect(screen.queryByTestId("rated-grid")).not.toBeInTheDocument();
    });

    describe("with On my services", () => {
      const heads = (n: number) => Array.from({ length: n }, (_, i) => ({ mediaType: "movie", tmdbId: i + 1 }));
      const open = async (head: unknown[], onServices: boolean, page = 1) => {
        setup({ items: [], total: 0, pageSize: 20 }, { watchlist: 900, watched: 0 });
        getCurrentUser.mockResolvedValue(withServices);
        getWatchlistHead.mockResolvedValue(head);
        getWhereToWatch.mockResolvedValue({ yours: onServices ? [{ id: 8 }] : [] });
        return WatchlistView({ tab: "watchlist", page, services: "mine", find });
      };

      it("searches before the scan, words the count as matches and keeps both in every link", async () => {
        render(await open(heads(3), true));
        expect(getWatchlistHead).toHaveBeenCalledWith(200, find, "en");
        expect(screen.getByText("3 of your 3 matching titles")).toBeInTheDocument();
        expect(toolbar().target).toEqual({ page: "watchlist", tab: "watchlist", services: "mine" });
        const services = JSON.parse(screen.getByTestId("services-toggle").textContent!);
        expect(services.offHref).toBe("/watchlist?q=dune&type=movie&sort=title");
        expect(services.onHref).toBe("/watchlist?services=mine&q=dune&type=movie&sort=title");
      });

      it("does not claim a total when the scan was full", async () => {
        render(await open(heads(200), true));
        expect(screen.getByText("200 among the first 200 of your matching titles from A to Z")).toBeInTheDocument();
      });

      it("tells no match apart from none on your services", async () => {
        const { unmount } = render(await open([], true));
        expect(toolbar().matches).toBe(0);
        expect(screen.queryByText(/on your services\.|of your/)).not.toBeInTheDocument();
        unmount();
        render(await open(heads(2), false));
        expect(toolbar().matches).toBeUndefined();
        expect(screen.getByText("None of the matching titles are on your services.")).toBeInTheDocument();
      });

      it("redirects past the end with everything kept", async () => {
        await expect(open(heads(21), true, 9)).rejects.toThrow(
          "REDIRECT:/watchlist?services=mine&q=dune&type=movie&sort=title&page=2",
        );
      });
    });
  });
});
