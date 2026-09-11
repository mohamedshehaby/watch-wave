import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import CastRow from "@/features/people/CastRow";
import type { CastMember } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const member = (over: Partial<CastMember>): CastMember => ({
  id: 287, name: "Brad Pitt", character: "Tyler Durden", profilePath: "/p.jpg", order: 0, ...over,
});

describe("CastRow", () => {
  it("renders nothing for an empty cast", () => {
    const { container } = render(<CastRow cast={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a heading, one link per member with name, character and w185 photo", () => {
    render(<CastRow cast={[member({}), member({ id: 2, name: "Edward Norton", character: "Narrator", profilePath: null })]} />);
    expect(screen.getByRole("heading", { name: "Cast" })).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/people/287");
    expect(screen.getByText("Tyler Durden")).toBeInTheDocument();
    expect(screen.getByAltText("")).toHaveAttribute("src", "https://image.tmdb.org/t/p/w185/p.jpg");
    // no photo -> initials fallback, no img
    expect(screen.getByText("EN")).toBeInTheDocument();
    expect(document.querySelectorAll("img")).toHaveLength(1);
  });

  it("uses a custom heading when a title is given", () => {
    render(<CastRow cast={[member({})]} title="Guest Stars" />);
    expect(screen.getByRole("heading", { name: "Guest Stars" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cast" })).not.toBeInTheDocument();
  });
});
