import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Filmography from "@/features/people/Filmography";
import type { FilmographyCredit } from "@/lib/types";

vi.mock("@/features/media/MediaCard", () => ({
  default: ({ media }: { media: { title: string } }) => <div data-testid="card">{media.title}</div>,
}));

const credit = (i: number, mediaType: "movie" | "tv" = "movie"): FilmographyCredit => ({
  mediaType, id: i, title: `${mediaType} ${i}`, overview: "", posterPath: null, backdropPath: null,
  releaseDate: "2020-01-01", rating: 7, genres: [], character: null,
});

describe("Filmography", () => {
  it("renders nothing when empty", () => {
    const { container } = render(<Filmography filmography={{ movies: [], series: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows counts, caps each section at 8 and expands on demand", () => {
    const movies = Array.from({ length: 10 }, (_, i) => credit(i + 1));
    const series = [credit(100, "tv")];
    render(<Filmography filmography={{ movies, series }} />);
    expect(screen.getByRole("heading", { name: "Movies (10)" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Series (1)" })).toBeInTheDocument();
    expect(screen.getAllByTestId("card")).toHaveLength(9);
    fireEvent.click(screen.getByRole("button", { name: "Show all 10" }));
    expect(screen.getAllByTestId("card")).toHaveLength(11);
    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getAllByTestId("card")).toHaveLength(9);
  });
});
