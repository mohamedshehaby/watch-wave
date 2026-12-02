import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RatingBadge from "./RatingBadge";

describe("RatingBadge", () => {
  it("renders nothing for null", () => {
    const { container } = render(<RatingBadge value={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([1, 8, 10])("renders %i with an accessible name", (value) => {
    render(<RatingBadge value={value} />);
    const badge = screen.getByLabelText(`Your rating: ${value} out of 10`);
    expect(badge.textContent).toBe(String(value));
  });
});
