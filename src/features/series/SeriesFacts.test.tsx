import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import SeriesFacts from "@/features/series/SeriesFacts";
import type { TvShowDetails } from "@/lib/types";

const show = (over: Partial<TvShowDetails> = {}): TvShowDetails => ({
  mediaType: "tv", id: 51025, title: "Paradise Hotel", overview: "", posterPath: null, backdropPath: null,
  releaseDate: "2005-09-14", rating: 6, genres: [], originalTitle: "Paradise Hotel", homepage: null,
  productionCompanies: [], seasons: [], numberOfEpisodes: 992, numberOfSeasons: 22, tagline: "",
  creators: [], networks: [], ...over,
});

describe("SeriesFacts", () => {
  it("shows season and episode counts and the first-aired date", () => {
    render(<SeriesFacts show={show({})} />);
    expect(screen.getByText("22 seasons · 992 episodes")).toBeInTheDocument();
    expect(screen.getByText("First aired September 14, 2005")).toBeInTheDocument();
  });

  it("uses singular units for a one-season, one-episode show", () => {
    render(<SeriesFacts show={show({ numberOfSeasons: 1, numberOfEpisodes: 1 })} />);
    expect(screen.getByText("1 season · 1 episode")).toBeInTheDocument();
  });

  it("shows the tagline when present", () => {
    render(<SeriesFacts show={show({ tagline: "Winter is coming." })} />);
    expect(screen.getByText("Winter is coming.")).toBeInTheDocument();
  });

  it("omits the first-aired date when there is none", () => {
    render(<SeriesFacts show={show({ releaseDate: "" })} />);
    expect(screen.queryByText(/^First aired/)).not.toBeInTheDocument();
  });
});
