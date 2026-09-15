import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import KeywordChips from "@/features/common/KeywordChips";
import type { Keyword } from "@/lib/types";

const keywords: Keyword[] = [
  { id: 9715, name: "superhero" },
  { id: 9717, name: "based on comic" },
];

describe("KeywordChips", () => {
  it("renders nothing when there are no keywords", () => {
    const { container } = render(<KeywordChips keywords={[]} mediaType="movie" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a heading and one link per keyword, pointing at the movie keyword route", () => {
    render(<KeywordChips keywords={keywords} mediaType="movie" />);
    expect(screen.getByRole("heading", { name: "Keywords" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "superhero" })).toHaveAttribute("href", "/keywords/9715");
    expect(screen.getByRole("link", { name: "based on comic" })).toHaveAttribute("href", "/keywords/9717");
  });

  it("carries ?type=tv for a series so the keyword page lists series", () => {
    render(<KeywordChips keywords={keywords} mediaType="tv" />);
    expect(screen.getByRole("link", { name: "superhero" })).toHaveAttribute("href", "/keywords/9715?type=tv");
  });
});
