import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import PeopleGrid from "@/features/people/PeopleGrid";
import type { Paginated, PersonSummary } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const person = (id: number, name: string): PersonSummary => ({
  id, name, profilePath: "/p.jpg", knownForDepartment: "Acting", knownFor: ["A Film"],
});

const page = (items: PersonSummary[]): Paginated<PersonSummary> => ({
  items, page: 1, totalPages: 3, totalResults: items.length,
});

describe("PeopleGrid", () => {
  it("renders a PersonCard per person, linking to the person page", () => {
    render(<PeopleGrid people={page([person(287, "Brad Pitt"), person(6384, "Keanu Reeves")])} />);
    expect(screen.getByRole("link", { name: /Brad Pitt/ })).toHaveAttribute("href", "/people/287");
    expect(screen.getByRole("link", { name: /Keanu Reeves/ })).toHaveAttribute("href", "/people/6384");
  });

  it("renders pagination when there are results", () => {
    render(<PeopleGrid people={page([person(287, "Brad Pitt")])} />);
    expect(screen.getByRole("navigation", { name: "pagination navigation" })).toBeInTheDocument();
  });

  it("shows an empty state and no pagination when the page is empty", () => {
    render(<PeopleGrid people={{ items: [], page: 1, totalPages: 0, totalResults: 0 }} />);
    expect(screen.getByText("No people to show right now.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "pagination navigation" })).not.toBeInTheDocument();
  });
});
