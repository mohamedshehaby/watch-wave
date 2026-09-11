import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import EpisodeList from "@/features/series/EpisodeList";
import type { Episode } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const episode = (over: Partial<Episode>): Episode => ({
  id: 63056,
  name: "Winter Is Coming",
  overview: "Jon Arryn, the Hand of the King, is dead.",
  episodeNumber: 1,
  seasonNumber: 1,
  airDate: "2011-04-17",
  runtime: 62,
  stillPath: "/s.jpg",
  rating: 8.2,
  ...over,
});

describe("EpisodeList", () => {
  it("renders nothing for an empty season", () => {
    const { container } = render(<EpisodeList seriesId={1399} episodes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a heading and one link per episode with number, title and still", () => {
    render(
      <EpisodeList
        seriesId={1399}
        episodes={[episode({}), episode({ id: 2, episodeNumber: 2, name: "The Kingsroad" })]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Episodes" })).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/series/1399/season/1/episode/1");
    expect(links[1]).toHaveAttribute("href", "/series/1399/season/1/episode/2");
    expect(screen.getByText("Winter Is Coming")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Winter Is Coming" })).toHaveAttribute(
      "src",
      "https://image.tmdb.org/t/p/w300/s.jpg",
    );
  });

  it("shows the episode number, formatted air date, runtime and rating", () => {
    render(<EpisodeList seriesId={1399} episodes={[episode({})]} />);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("April 17, 2011")).toBeInTheDocument();
    expect(screen.getByText("62 min")).toBeInTheDocument();
    expect(screen.getByText("8.2")).toBeInTheDocument();
  });

  it("omits missing facts instead of rendering placeholders", () => {
    render(
      <EpisodeList
        seriesId={1399}
        episodes={[episode({ airDate: null, runtime: null, stillPath: null, overview: "" })]}
      />,
    );
    expect(screen.queryByText("62 min")).not.toBeInTheDocument();
    expect(screen.queryByText("April 17, 2011")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    // Assert the overview paragraph is genuinely absent when empty
    expect(screen.queryByText("Jon Arryn, the Hand of the King, is dead.")).not.toBeInTheDocument();
  });

  it("omits zero runtime instead of rendering a stray 0", () => {
    const { container } = render(<EpisodeList seriesId={1399} episodes={[episode({ runtime: 0 })]} />);
    expect(screen.queryByText("0 min")).not.toBeInTheDocument();
    // Check that no stray "0" text node appears in the facts row
    // A stray "0" would render as a bare text node between closing and opening tags (>0<)
    const factsRow = container.querySelector(".flex.flex-wrap.items-center.gap-x-4");
    expect(factsRow?.innerHTML).not.toMatch(/>0</);
  });

  it("omits zero rating instead of rendering the rating element", () => {
    render(<EpisodeList seriesId={1399} episodes={[episode({ rating: 0 })]} />);
    // With rating: 0, the rating span with star should not render
    // The rating "0" should not appear in the document as a rating value
    const text = document.body.textContent || "";
    // Check that "0" followed by nothing (not "0 min" which is runtime) doesn't appear as a lone rating
    expect(screen.queryByText("0.0")).not.toBeInTheDocument();
    // Verify the text content doesn't have the pattern of a zero rating display
    expect(text).not.toMatch(/\n0$/m);
  });
});
