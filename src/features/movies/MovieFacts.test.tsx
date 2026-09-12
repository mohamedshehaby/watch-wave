import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import MovieFacts from "@/features/movies/MovieFacts";
import type { MovieDetails } from "@/lib/types";

const movie = (over: Partial<MovieDetails> = {}): MovieDetails => ({
  mediaType: "movie", id: 634649, title: "Spider-Man: No Way Home", overview: "", posterPath: null,
  backdropPath: null, releaseDate: "2021-12-15", rating: 8, genres: [], originalTitle: "Spider-Man: No Way Home",
  homepage: null, productionCompanies: [], runtime: 148, tagline: "The Multiverse unleashed.",
  collection: { id: 531241, name: "Spider-Man (MCU) Collection" }, ...over,
});

describe("MovieFacts", () => {
  it("renders nothing when there is no runtime, release date, tagline or collection", () => {
    const { container } = render(
      <MovieFacts movie={movie({ runtime: null, releaseDate: "", tagline: null, collection: null })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the release date, formatted runtime and tagline", () => {
    render(<MovieFacts movie={movie({})} />);
    expect(screen.getByText("December 15, 2021")).toBeInTheDocument();
    expect(screen.getByText("2h 28m")).toBeInTheDocument();
    expect(screen.getByText("The Multiverse unleashed.")).toBeInTheDocument();
  });

  it("links to #collection with the collection's name when present", () => {
    render(<MovieFacts movie={movie({})} />);
    const link = screen.getByRole("link", { name: "Part of Spider-Man (MCU) Collection" });
    expect(link).toHaveAttribute("href", "#collection");
  });

  it("omits the Part of link when there is no collection", () => {
    render(<MovieFacts movie={movie({ collection: null })} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders the certification slot inside the facts row and the links slot at the end", () => {
    render(
      <MovieFacts
        movie={movie({})}
        certification={<span data-slot="certification">PG-13</span>}
        links={<span data-slot="links">links</span>}
      />,
    );
    expect(screen.getByText("PG-13")).toBeInTheDocument();
    expect(screen.getByText("links")).toBeInTheDocument();
  });

  it("still renders when only the slots have content", () => {
    const { container } = render(
      <MovieFacts
        movie={movie({ runtime: null, releaseDate: "", tagline: null, collection: null })}
        certification={<span>PG-13</span>}
      />,
    );
    expect(container).not.toBeEmptyDOMElement();
    expect(screen.getByText("PG-13")).toBeInTheDocument();
  });
});
