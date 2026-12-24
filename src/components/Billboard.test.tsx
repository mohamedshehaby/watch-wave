import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Billboard from "@/components/Billboard";
import type { MediaSummary } from "@/lib/types";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={String(props.alt)}
      src={String(props.src)}
      loading={props.loading as "lazy" | undefined}
      data-preload={String(props.preload ?? false)}
      data-fetch-priority={String(props.fetchPriority ?? "")}
    />
  ),
}));

const media: MediaSummary = {
  mediaType: "movie", id: 42, title: "Test Movie", overview: "Short.", posterPath: null,
  backdropPath: "/back.jpg", releaseDate: "2024-05-01", rating: 7, genres: ["Action"],
};

describe("Billboard", () => {
  it("is a real link to the title's page when it is a carousel slide", () => {
    render(<Billboard media={media} href="/movies/42" />);
    const link = screen.getByRole("link", { name: "Test Movie" });
    expect(link).toHaveAttribute("href", "/movies/42");
    // A sibling over the slide, never a wrapper: nothing is nested inside the anchor.
    expect(link).toBeEmptyDOMElement();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("is not a link on the title's own page, where the title is the page's h1", () => {
    render(<Billboard media={media} titleAs="h1" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Test Movie" })).toBeInTheDocument();
  });

  it("renders a title whose overview TMDB sent as null", () => {
    render(<Billboard media={{ ...media, overview: null as unknown as string }} />);
    expect(screen.getByText("Test Movie")).toBeInTheDocument();
  });

  it("adds an ellipsis only to an overview it cut", () => {
    const { rerender } = render(<Billboard media={media} />);
    expect(screen.getByText("Short.")).toBeInTheDocument();
    rerender(<Billboard media={{ ...media, overview: "" }} />);
    expect(screen.queryByText("...")).not.toBeInTheDocument();
    rerender(<Billboard media={{ ...media, overview: "x".repeat(201) }} />);
    expect(screen.getByText("x".repeat(200) + "...")).toBeInTheDocument();
  });

  it("asks TMDB for a 1280px backdrop, lazily, and never for the original", () => {
    render(<Billboard media={media} />);
    const image = screen.getByRole("img", { name: "Test Movie" });
    expect(image).toHaveAttribute("src", "https://image.tmdb.org/t/p/w1280/back.jpg");
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).toHaveAttribute("data-preload", "false");
  });

  it("preloads the picture at high priority when it is the page's first", () => {
    render(<Billboard media={media} priority />);
    const image = screen.getByRole("img", { name: "Test Movie" });
    expect(image).toHaveAttribute("data-preload", "true");
    expect(image).toHaveAttribute("data-fetch-priority", "high");
    expect(image).not.toHaveAttribute("loading");
  });
});
