import { render } from "@testing-library/react";
import { it, expect } from "vitest";
import HeroLibraryControls from "./HeroLibraryControls";

const media = { mediaType: "movie" as const, tmdbId: 969681, title: "T", posterPath: "/p.jpg" };

it("renders an empty row while the placeholders render nothing", () => {
  const { container } = render(<HeroLibraryControls {...media} />);
  expect(container.firstElementChild).not.toBeNull();
  expect(container.firstElementChild!.childElementCount).toBe(0);
  expect(container.textContent).toBe("");
});
