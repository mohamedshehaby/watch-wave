import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MediaCard from "@/features/media/MediaCard";
import type { MediaSummary } from "@/lib/types";

function renderWithQuery(ui: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const base: MediaSummary = {
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/back.jpg", releaseDate: "2024-05-01", rating: 7.456, genres: ["Action", "Drama"],
};

describe("MediaCard", () => {
  it("renders title, year, one-decimal rating, genres and the w500 backdrop", () => {
    renderWithQuery(<MediaCard media={base} />);
    expect(screen.getByText("Test Movie")).toBeInTheDocument();
    expect(screen.getByText("2024")).toBeInTheDocument();
    expect(screen.getByText("7.5")).toBeInTheDocument();
    expect(screen.getByText("Action")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://image.tmdb.org/t/p/w500/back.jpg");
  });

  it("has an overlay anchor pointing at the movie route for movies, named by the title", () => {
    renderWithQuery(<MediaCard media={base} />);
    // The card's <a> is a sibling overlay, not a wrapper around the whole
    // tree — that's what makes middle-click, Cmd-click, "copy link address"
    // and crawlers work without nesting FavoriteButton's <button> inside it.
    // aria-label carries the accessible name, since the visible title text
    // lives in the footer, outside this anchor.
    expect(screen.getByRole("link", { name: "Test Movie" })).toHaveAttribute("href", "/movies/42");
  });

  it("has an overlay anchor pointing at the series route for tv", () => {
    renderWithQuery(<MediaCard media={{ ...base, mediaType: "tv", id: 7 }} />);
    expect(screen.getByRole("link", { name: "Test Movie" })).toHaveAttribute("href", "/series/7");
  });

  it("renders no favorite overlay when initialIsFavorite is omitted", () => {
    renderWithQuery(<MediaCard media={base} />);
    expect(screen.queryByRole("button", { name: /favorites/ })).not.toBeInTheDocument();
  });

  it("renders the favorite overlay reflecting initialIsFavorite when provided", () => {
    renderWithQuery(<MediaCard media={base} initialIsFavorite />);
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toBeInTheDocument();
  });

  it("keeps the favorite button out of the card's anchor, and clicking it does not navigate", () => {
    renderWithQuery(<MediaCard media={base} initialIsFavorite />);
    const link = screen.getByRole("link", { name: "Test Movie" });
    const button = screen.getByRole("button", { name: "Remove from favorites" });
    // A <button> inside an <a> is invalid HTML and a nested-interactive
    // a11y hazard — the two must be siblings under the Card, not
    // ancestor/descendant.
    expect(link).not.toContainElement(button);
    const handleLinkClick = vi.fn();
    link.addEventListener("click", handleLinkClick);
    fireEvent.click(button);
    // The button is a sibling of the anchor, not a descendant, so the click
    // never bubbles into it — no preventDefault/stopPropagation is needed.
    expect(handleLinkClick).not.toHaveBeenCalled();
  });
});
