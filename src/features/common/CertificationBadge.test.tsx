import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import CertificationBadge from "@/features/common/CertificationBadge";

describe("CertificationBadge", () => {
  it("renders nothing without a rating", () => {
    const { container } = render(<CertificationBadge certification={{ rating: null, releaseDate: null }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the rating text and explains the region in a title", () => {
    render(<CertificationBadge certification={{ rating: "PG-13", releaseDate: null }} />);
    expect(screen.getByText("PG-13")).toBeInTheDocument();
    expect(screen.getByTitle("US certification")).toBeInTheDocument();
    expect(screen.getByTitle("US certification")).toHaveAttribute("aria-label", "US certification");
  });

  it("adds the US release date to the title when the mapper found one", () => {
    render(<CertificationBadge certification={{ rating: "PG-13", releaseDate: "2026-07-31" }} />);
    expect(screen.getByTitle("US certification, released July 31, 2026")).toBeInTheDocument();
  });

  it("still renders when the date is unparsable, without an empty date fragment", () => {
    render(<CertificationBadge certification={{ rating: "TV-MA", releaseDate: "not-a-date" }} />);
    expect(screen.getByTitle("US certification")).toBeInTheDocument();
  });
});
