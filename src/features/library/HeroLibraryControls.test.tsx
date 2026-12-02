import { render, screen } from "@testing-library/react";
import { beforeEach, it, expect, vi } from "vitest";

const { statusProps, ratingProps } = vi.hoisted(() => ({
  statusProps: vi.fn(),
  ratingProps: vi.fn(),
}));

// Stubs keep this test independent of whatever sub-projects 2 and 3 put inside the children.
vi.mock("@/features/library/StatusControls", () => ({
  default: (props: unknown) => {
    statusProps(props);
    return <span data-testid="stub">status</span>;
  },
}));
vi.mock("@/features/ratings/RatingControl", () => ({
  default: (props: unknown) => {
    ratingProps(props);
    return <span data-testid="stub">rating</span>;
  },
}));

import HeroLibraryControls from "./HeroLibraryControls";

const media = { mediaType: "movie" as const, tmdbId: 969681, title: "T", posterPath: "/p.jpg" };

beforeEach(() => vi.clearAllMocks());

it("renders StatusControls then RatingControl, each with exactly the media it was given", () => {
  render(<HeroLibraryControls {...media} />);
  expect(screen.getAllByTestId("stub").map((n) => n.textContent)).toEqual(["status", "rating"]);
  expect(statusProps).toHaveBeenCalledWith(media);
  expect(ratingProps).toHaveBeenCalledWith(media);
});
