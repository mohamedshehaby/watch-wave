import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SeasonPicker from "@/features/series/SeasonPicker";
import type { Season } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const season = (over: Partial<Season>): Season => ({
  id: 3624,
  name: "Season 1",
  overview: "Trouble is brewing in the Seven Kingdoms of Westeros.",
  seasonNumber: 1,
  episodeCount: 10,
  airDate: "2011-04-17",
  posterPath: "/p.jpg",
  ...over,
});

describe("SeasonPicker", () => {
  it("renders nothing when there are no seasons", () => {
    const { container } = render(<SeasonPicker seriesId={1399} seasons={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("omits season 0 (Specials) and renders nothing if it was the only season", () => {
    const { container } = render(
      <SeasonPicker seriesId={1399} seasons={[season({ seasonNumber: 0, name: "Specials" })]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("omits a season with no episodes and renders nothing if it was the only season", () => {
    const { container } = render(
      <SeasonPicker
        seriesId={1399}
        seasons={[season({ seasonNumber: 6, name: "Season 6", episodeCount: 0 })]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one link per season with episode count and year, sorted ascending", () => {
    render(
      <SeasonPicker
        seriesId={1399}
        seasons={[
          season({ seasonNumber: 0, name: "Specials" }),
          season({ id: 2, seasonNumber: 2, name: "Season 2", episodeCount: 8, airDate: "2012-04-01" }),
          season({ id: 1, seasonNumber: 1, name: "Season 1" }),
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Seasons" })).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/series/1399/season/1");
    expect(links[1]).toHaveAttribute("href", "/series/1399/season/2");
    expect(screen.queryByText("Specials")).not.toBeInTheDocument();
    expect(screen.getByText("10 episodes")).toBeInTheDocument();
    expect(screen.getByText("8 episodes")).toBeInTheDocument();
    expect(screen.getByText("2011")).toBeInTheDocument();
    expect(screen.getByText("2012")).toBeInTheDocument();
  });

  it("renders a poster at w342 and falls back to the season name when there is none", () => {
    render(
      <SeasonPicker
        seriesId={1399}
        seasons={[season({}), season({ id: 2, seasonNumber: 2, name: "Season 2", posterPath: null })]}
      />,
    );
    expect(screen.getByRole("img", { name: "Season 1" })).toHaveAttribute(
      "src",
      "https://image.tmdb.org/t/p/w342/p.jpg",
    );
    expect(screen.queryByRole("img", { name: "Season 2" })).not.toBeInTheDocument();
  });

  it("writes a singular label for a one-episode season and omits an unknown year", () => {
    render(
      <SeasonPicker seriesId={1399} seasons={[season({ episodeCount: 1, airDate: null })]} />,
    );
    expect(screen.getByText("1 episode")).toBeInTheDocument();
    expect(screen.queryByText("2011")).not.toBeInTheDocument();
  });
});
