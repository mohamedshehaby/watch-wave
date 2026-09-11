import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Breadcrumbs from "@/features/common/Breadcrumbs";

describe("Breadcrumbs", () => {
  it("renders nothing when there are no items", () => {
    const { container } = render(<Breadcrumbs items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links every item that has an href and leaves the last one unlinked", () => {
    render(
      <Breadcrumbs
        items={[
          { label: "Game of Thrones", href: "/series/1399" },
          { label: "Season 1", href: "/series/1399/season/1" },
          { label: "Winter Is Coming" },
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: "Game of Thrones" })).toHaveAttribute(
      "href",
      "/series/1399",
    );
    expect(screen.getByRole("link", { name: "Season 1" })).toHaveAttribute(
      "href",
      "/series/1399/season/1",
    );
    expect(screen.getByText("Winter Is Coming")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Winter Is Coming" })).not.toBeInTheDocument();
  });

  it("exposes a navigation landmark", () => {
    render(<Breadcrumbs items={[{ label: "Series", href: "/series" }, { label: "Now" }]} />);
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
  });

  it("marks the current-page crumb with aria-current, and no other crumb", () => {
    render(
      <Breadcrumbs
        items={[
          { label: "Game of Thrones", href: "/series/1399" },
          { label: "Season 1", href: "/series/1399/season/1" },
          { label: "Winter Is Coming" },
        ]}
      />,
    );

    expect(screen.getByText("Winter Is Coming")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Game of Thrones" })).not.toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Season 1" })).not.toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
