import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MediaGrid from "@/features/media/MediaGrid";
import type { MediaSummary, Paginated } from "@/lib/types";

const push = vi.fn();
// Signed out: no seen marks, and no QueryClient needed.
vi.mock("@/features/library/useSeenKeys", () => ({ useSeenKeys: () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const item: MediaSummary = {
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/back.jpg", releaseDate: "2024-05-01", rating: 7.456, genres: ["Action", "Drama"],
};

const page: Paginated<MediaSummary> = { items: [item], page: 1, totalPages: 3, totalResults: 3 };

describe("MediaGrid", () => {
  it("renders the title as a heading and the See All link when hideTitle is not set", async () => {
    render(
      await MediaGrid({
        title: "Action Movies",
        href: "/movies/genre/28",
        fetchItems: () => Promise.resolve(page),
      }),
    );
    expect(screen.getByRole("heading", { name: "Action Movies" })).toBeInTheDocument();
    expect(screen.getByText("See All")).toBeInTheDocument();
  });

  it("omits the title heading but keeps the See All link when hideTitle is true", async () => {
    render(
      await MediaGrid({
        title: "Action Movies",
        href: "/movies/genre/28",
        hideTitle: true,
        fetchItems: () => Promise.resolve(page),
      }),
    );
    expect(screen.queryByRole("heading", { name: "Action Movies" })).not.toBeInTheDocument();
    expect(screen.queryByText("Action Movies")).not.toBeInTheDocument();
    expect(screen.getByText("See All")).toBeInTheDocument();
  });

  it("says so when a page has no titles and emptyText is given", async () => {
    const empty: Paginated<MediaSummary> = { items: [], page: 1, totalPages: 0, totalResults: 0 };
    render(await MediaGrid({ title: "Action Movies", hideTitle: true, emptyText: "No titles match these filters.", fetchItems: () => Promise.resolve(empty) }));
    expect(screen.getByText("No titles match these filters.")).toBeInTheDocument();
  });

  it("never shows emptyText when there are titles", async () => {
    render(await MediaGrid({ title: "Action Movies", emptyText: "No titles match these filters.", fetchItems: () => Promise.resolve(page) }));
    expect(screen.queryByText("No titles match these filters.")).not.toBeInTheDocument();
  });

  it("renders a heading node in place of the title, with the same h2", async () => {
    render(
      await MediaGrid({
        title: "The Matrix",
        heading: <>Because you liked <bdi>The Matrix</bdi></>,
        fetchItems: () => Promise.resolve(page),
      }),
    );
    const heading = screen.getByRole("heading", { level: 2, name: "Because you liked The Matrix" });
    expect(heading.querySelector("bdi")).toHaveTextContent("The Matrix");
  });

  it("draws the title as the page's h1 when asked, and as an h2 otherwise", async () => {
    const { unmount } = render(await MediaGrid({ title: "Popular Movies", headingLevel: "h1", fetchItems: () => Promise.resolve(page) }));
    const h1 = screen.getByRole("heading", { level: 1, name: "Popular Movies" });
    const classes = h1.className;
    unmount();
    render(await MediaGrid({ title: "Popular Movies", fetchItems: () => Promise.resolve(page) }));
    // Same classes either way, so the page looks the same.
    expect(screen.getByRole("heading", { level: 2, name: "Popular Movies" }).className).toBe(classes);
  });
});
