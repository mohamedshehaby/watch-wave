import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MediaCard from "@/features/media/MediaCard";
import type { MediaSummary } from "@/lib/types";

function renderWithQuery(ui: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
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

  it("navigates to the movie route for movies", () => {
    renderWithQuery(<MediaCard media={base} />);
    fireEvent.click(screen.getByText("Test Movie"));
    expect(push).toHaveBeenCalledWith("/movies/42");
  });

  it("navigates to the series route for tv", () => {
    renderWithQuery(<MediaCard media={{ ...base, mediaType: "tv", id: 7 }} />);
    fireEvent.click(screen.getByText("Test Movie"));
    expect(push).toHaveBeenCalledWith("/series/7");
  });

  it("renders no favorite overlay when initialIsFavorite is omitted", () => {
    renderWithQuery(<MediaCard media={base} />);
    expect(screen.queryByRole("button", { name: /favorites/ })).not.toBeInTheDocument();
  });

  it("renders the favorite overlay reflecting initialIsFavorite when provided", () => {
    renderWithQuery(<MediaCard media={base} initialIsFavorite />);
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toBeInTheDocument();
  });
});
