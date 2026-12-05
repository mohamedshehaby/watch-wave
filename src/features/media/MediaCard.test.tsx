import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toggleFavorite } from "@/lib/actions/favorites";
import MediaCard from "@/features/media/MediaCard";
import type { MediaSummary } from "@/lib/types";

function renderWithQuery(ui: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/actions/favorites", () => ({ toggleFavorite: vi.fn() }));

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={String(props.alt)} src={String(props.src)} className={props.className as string | undefined} />
  ),
}));

vi.mock("@/features/ratings/RatingBadge", () => ({
  default: ({ value }: { value: number | null }) => <span data-testid="rating-badge">{value}</span>,
}));

const base: MediaSummary = {
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/back.jpg", releaseDate: "2024-05-01", rating: 7.456, genres: ["Action", "Drama"],
};

describe("MediaCard", () => {
  it("shows the user's rating badge when userRating is given", () => {
    renderWithQuery(<MediaCard media={base} userRating={8} />);
    expect(screen.getByTestId("rating-badge")).toHaveTextContent("8");
  });

  it("renders no badge slot without userRating", () => {
    renderWithQuery(<MediaCard media={base} />);
    expect(screen.queryByTestId("rating-badge")).not.toBeInTheDocument();
  });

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

  it("gives the overlay anchor a visible inset focus ring and lifts the image on focus", () => {
    renderWithQuery(<MediaCard media={base} />);
    // The Card's overflow-hidden clips a default outline, so the ring must be
    // inset and the image must react to keyboard focus as it does to hover.
    const link = screen.getByRole("link", { name: "Test Movie" });
    for (const cls of [
      "rounded-[14px]",
      "focus-visible:outline-none",
      "focus-visible:ring-2",
      "focus-visible:ring-inset",
      "focus-visible:ring-accent",
    ]) {
      expect(link).toHaveClass(cls);
    }
    expect(screen.getByRole("img")).toHaveClass(
      "group-focus-within:scale-110",
      "group-focus-within:brightness-90",
    );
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

  it.each([[true, 1], [false, 0]])("refreshOnSave=%s -> %i router refreshes after a heart toggle", async (flag, calls) => {
    vi.mocked(toggleFavorite).mockResolvedValue({ isFavorite: false });
    renderWithQuery(<MediaCard media={base} initialIsFavorite refreshOnSave={flag} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove from favorites" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add to favorites" })).toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 20));
    expect(refresh).toHaveBeenCalledTimes(calls);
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

  describe("availableOn (the user's services)", () => {
    const service = (id: number, name: string, logoPath: string | null = `/${id}.png`) => ({ id, name, logoPath, priority: id });

    it("renders no services badge by default", () => {
      renderWithQuery(<MediaCard media={base} />);
      expect(screen.queryByRole("img", { name: /^On your services/ })).not.toBeInTheDocument();
    });

    it("renders no badge for an empty list", () => {
      renderWithQuery(<MediaCard media={base} availableOn={[]} />);
      expect(screen.queryByRole("img", { name: /^On your services/ })).not.toBeInTheDocument();
    });

    it("names every service, shows at most three logos and counts the rest", () => {
      const five = [service(8, "Netflix"), service(1899, "Max"), service(9, "Amazon Prime Video"), service(337, "Disney Plus"), service(15, "Hulu")];
      renderWithQuery(<MediaCard media={base} availableOn={five} />);
      const badge = screen.getByRole("img", {
        name: "On your services: Netflix, Max, Amazon Prime Video, Disney Plus, Hulu",
      });
      expect(badge.querySelectorAll("img")).toHaveLength(3);
      expect(badge).toHaveTextContent("+2");
    });

    it("renders no <img> for a service TMDB has no logo for", () => {
      renderWithQuery(<MediaCard media={base} availableOn={[service(300, "Pluto TV", null)]} />);
      const badge = screen.getByRole("img", { name: "On your services: Pluto TV" });
      expect(badge.querySelector("img")).toBeNull();
    });
  });
});
