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
  });
});
