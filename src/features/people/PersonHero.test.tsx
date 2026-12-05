import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import PersonHero from "@/features/people/PersonHero";
import type { Person } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const person: Person = {
  id: 287, name: "Brad Pitt", biography: "Bio.", birthday: "1963-12-18", deathday: null,
  placeOfBirth: "Shawnee, Oklahoma, USA", profilePath: "/p.jpg", knownForDepartment: "Acting",
};

describe("PersonHero", () => {
  it("renders name as h1, facts, photo and biography", () => {
    render(<PersonHero person={person} />);
    expect(screen.getByRole("heading", { level: 1, name: "Brad Pitt" })).toBeInTheDocument();
    expect(screen.getByText("Acting")).toBeInTheDocument();
    expect(screen.getByText("December 18, 1963")).toBeInTheDocument();
    expect(screen.getByText("Shawnee, Oklahoma, USA")).toBeInTheDocument();
    expect(screen.queryByText("Died")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Brad Pitt" })).toHaveAttribute("src", "https://image.tmdb.org/t/p/h632/p.jpg");
    expect(screen.getByText("Bio.")).toBeInTheDocument();
  });

  it("shows initials without a photo and a Died row when applicable", () => {
    render(<PersonHero person={{ ...person, profilePath: null, deathday: "2020-02-02" }} />);
    expect(screen.getByText("BP")).toBeInTheDocument();
    expect(screen.getByText("Died")).toBeInTheDocument();
    expect(screen.getByText("February 2, 2020")).toBeInTheDocument();
  });

  it("renders the links slot under the facts list", () => {
    render(<PersonHero person={person} links={<span>external links</span>} />);
    expect(screen.getByText("external links")).toBeInTheDocument();
  });

  it("renders the action slot in the name's row, after the <h1>", () => {
    render(<PersonHero person={person} action={<button type="button">Follow</button>} />);
    const h1 = screen.getByRole("heading", { level: 1, name: "Brad Pitt" });
    const action = screen.getByRole("button", { name: "Follow" });
    expect(action.parentElement).toBe(h1.parentElement);
    expect(h1.nextElementSibling).toBe(action);
  });

  it("keeps the <h1> alone in its row when the action renders nothing (signed out)", () => {
    const Nothing = () => null;
    render(<PersonHero person={person} action={<Nothing />} />);
    const h1 = screen.getByRole("heading", { level: 1, name: "Brad Pitt" });
    expect(h1.parentElement?.children).toHaveLength(1);
  });

  it("renders without a links slot exactly as before", () => {
    render(<PersonHero person={person} />);
    expect(screen.queryByText("external links")).not.toBeInTheDocument();
  });
});
