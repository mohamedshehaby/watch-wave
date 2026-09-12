import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import PersonCard from "@/features/people/PersonCard";
import type { PersonSummary } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const person = (over: Partial<PersonSummary>): PersonSummary => ({
  id: 6384,
  name: "Keanu Reeves",
  profilePath: "/p.jpg",
  knownForDepartment: "Acting",
  knownFor: ["The Matrix", "John Wick"],
  ...over,
});

describe("PersonCard", () => {
  it("links to the person page and shows the h632 photo, name and known-for line", () => {
    render(<PersonCard person={person({})} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/people/6384");
    expect(screen.getByRole("img", { name: "Keanu Reeves" })).toHaveAttribute(
      "src",
      "https://image.tmdb.org/t/p/h632/p.jpg",
    );
    expect(screen.getByText("Keanu Reeves")).toBeInTheDocument();
    expect(screen.getByText("The Matrix, John Wick")).toBeInTheDocument();
  });

  it("falls back to initials without a photo and omits the known-for line when it is empty", () => {
    render(<PersonCard person={person({ profilePath: null, knownFor: [] })} />);
    expect(screen.getByText("KR")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText(",")).not.toBeInTheDocument();
  });
});
