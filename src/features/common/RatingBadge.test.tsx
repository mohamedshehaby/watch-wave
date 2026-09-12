import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import RatingBadge from "@/features/common/RatingBadge";

describe("RatingBadge", () => {
  it("renders nothing for a null rating", () => {
    const { container } = render(<RatingBadge rating={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the rating to one decimal", () => {
    render(<RatingBadge rating={8} />);
    expect(screen.getByText("8.0")).toBeInTheDocument();
  });

  it("rounds an already-precise rating to one decimal", () => {
    render(<RatingBadge rating={7.456} />);
    expect(screen.getByText("7.5")).toBeInTheDocument();
  });
});
