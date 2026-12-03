import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RecentlyViewed from "@/features/media/RecentlyViewed";
import { RECENT_KEY, type RecentItem } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const { mockUseCurrentUser, mockGetRecentViews } = vi.hoisted(() => ({
  mockUseCurrentUser: vi.fn(),
  mockGetRecentViews: vi.fn(),
}));

vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: mockUseCurrentUser }));
vi.mock("@/lib/actions/recentViews", () => ({ getRecentViews: mockGetRecentViews }));

const signedOut = { user: undefined, isLoading: false, error: null };

beforeEach(() => {
  window.localStorage.clear();
  mockUseCurrentUser.mockReset().mockReturnValue(signedOut);
  mockGetRecentViews.mockReset().mockResolvedValue([]);
});

function renderWithQuery(ui: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

const item = (over: Partial<RecentItem> = {}): RecentItem => ({
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/b.jpg", releaseDate: "2024-05-01", rating: 7.5, genres: ["Action"],
  viewedAt: "2026-09-12T00:00:00.000Z", ...over,
});

function seed(items: RecentItem[]) {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify(items));
}

describe("RecentlyViewed", () => {
  it("renders nothing when nothing has been viewed", () => {
    window.localStorage.clear();
    const { container } = renderWithQuery(<RecentlyViewed />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the stored value is corrupt", () => {
    window.localStorage.setItem(RECENT_KEY, "{not json");
    const { container } = renderWithQuery(<RecentlyViewed />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a titled row of cards for the stored items", () => {
    seed([item({ id: 1, title: "First" }), item({ id: 2, title: "Second" })]);
    renderWithQuery(<RecentlyViewed />);
    expect(screen.getByRole("heading", { name: "Recently Viewed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /First/ })).toHaveAttribute("href", "/movies/1");
    expect(screen.getByText("Second")).toBeInTheDocument();
  });

  it("links a tv entry at the series route", () => {
    seed([item({ mediaType: "tv", id: 9, title: "A Show" })]);
    renderWithQuery(<RecentlyViewed />);
    expect(screen.getByRole("link", { name: /A Show/ })).toHaveAttribute("href", "/series/9");
  });

  it("shows at most RECENT_DISPLAY cards even though more are stored", () => {
    seed(Array.from({ length: 12 }, (_, i) => item({ id: i + 1, title: `Title ${i + 1}` })));
    renderWithQuery(<RecentlyViewed />);
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.getByText("Title 1")).toBeInTheDocument();
    expect(screen.queryByText("Title 5")).not.toBeInTheDocument();
  });

  it("renders no favorite overlay", () => {
    seed([item()]);
    renderWithQuery(<RecentlyViewed />);
    expect(screen.queryByRole("button", { name: /favorites/ })).not.toBeInTheDocument();
  });
});

describe("RecentlyViewed — session", () => {
  const signedIn = (id = "user1") => ({ user: { id }, isLoading: false, error: null });

  it("signed out: never calls the server action", () => {
    seed([item({ id: 1, title: "Local" })]);
    renderWithQuery(<RecentlyViewed />);
    expect(screen.getByRole("link", { name: /Local/ })).toBeInTheDocument();
    expect(mockGetRecentViews).not.toHaveBeenCalled();
  });

  it("signed in: renders the server list", async () => {
    mockUseCurrentUser.mockReturnValue(signedIn());
    mockGetRecentViews.mockResolvedValue([item({ id: 1, title: "From Server" })]);
    renderWithQuery(<RecentlyViewed />);
    expect(await screen.findByRole("link", { name: /From Server/ })).toHaveAttribute("href", "/movies/1");
    expect(screen.getByRole("heading", { name: "Recently Viewed" })).toBeInTheDocument();
  });

  it("signed in: ignores local storage entries", async () => {
    seed([item({ id: 9, title: "Local Only" })]);
    mockUseCurrentUser.mockReturnValue(signedIn());
    mockGetRecentViews.mockResolvedValue([item({ id: 1, title: "From Server" })]);
    renderWithQuery(<RecentlyViewed />);
    await screen.findByText("From Server");
    expect(screen.queryByText("Local Only")).not.toBeInTheDocument();
  });

  it("signed in: renders nothing when the account has no views, even with local entries", async () => {
    seed([item({ id: 9, title: "Local Only" })]);
    mockUseCurrentUser.mockReturnValue(signedIn());
    const { container } = renderWithQuery(<RecentlyViewed />);
    await waitFor(() => expect(mockGetRecentViews).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("signed in: shows at most RECENT_DISPLAY cards", async () => {
    mockUseCurrentUser.mockReturnValue(signedIn());
    mockGetRecentViews.mockResolvedValue(Array.from({ length: 12 }, (_, i) => item({ id: i + 1, title: `Title ${i + 1}` })));
    renderWithQuery(<RecentlyViewed />);
    await screen.findByText("Title 1");
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  it("signed in: renders nothing when the server list fails", async () => {
    seed([item({ id: 9, title: "Local Only" })]);
    mockUseCurrentUser.mockReturnValue(signedIn());
    mockGetRecentViews.mockRejectedValue(new Error("db down"));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <RecentlyViewed />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(client.getQueryCache().getAll()[0]?.state.status).toBe("error"));
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing while the session is loading, even with local entries", () => {
    seed([item({ id: 9, title: "Local Only" })]);
    mockUseCurrentUser.mockReturnValue({ user: undefined, isLoading: true, error: null });
    const { container } = renderWithQuery(<RecentlyViewed />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the session lookup errored, even with local entries", () => {
    seed([item({ id: 9, title: "Local Only" })]);
    mockUseCurrentUser.mockReturnValue({ user: undefined, isLoading: false, error: new Error("x") });
    const { container } = renderWithQuery(<RecentlyViewed />);
    expect(container).toBeEmptyDOMElement();
  });

  it("keys the server list by user id", async () => {
    const client = new QueryClient();
    const ui = () => (
      <QueryClientProvider client={client}>
        <RecentlyViewed />
      </QueryClientProvider>
    );
    mockUseCurrentUser.mockReturnValue(signedIn("user1"));
    mockGetRecentViews.mockResolvedValue([item({ id: 1, title: "A's Movie" })]);
    const { rerender } = render(ui());
    await screen.findByText("A's Movie");

    mockUseCurrentUser.mockReturnValue(signedIn("user2"));
    mockGetRecentViews.mockResolvedValue([]);
    rerender(ui());
    await waitFor(() => expect(screen.queryByText("A's Movie")).not.toBeInTheDocument());
    expect(mockGetRecentViews).toHaveBeenCalledTimes(2);
  });
});
