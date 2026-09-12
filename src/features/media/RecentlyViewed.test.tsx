import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RecentlyViewed from "@/features/media/RecentlyViewed";
import { RECENT_KEY, type RecentItem } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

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
