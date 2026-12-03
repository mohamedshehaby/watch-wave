import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SeriesProgress from "@/features/series/SeriesProgress";

let state: { ready: boolean; watched: Set<string> };
vi.mock("@/features/series/useEpisodeWatches", () => ({
  useEpisodeWatches: () => ({ ...state, isPending: false, setEpisode: vi.fn(), setSeason: vi.fn() }),
}));

const seasons = [
  { seasonNumber: 0, episodeCount: 5 },
  { seasonNumber: 1, episodeCount: 10 },
  { seasonNumber: 2, episodeCount: 52 },
];
const keys = (n: number) => new Set(Array.from({ length: n }, (_, i) => `1:${i + 1}`));

beforeEach(() => {
  state = { ready: true, watched: keys(1) };
});

describe("SeriesProgress", () => {
  it("renders nothing until ready", () => {
    state.ready = false;
    expect(render(<SeriesProgress showId={1} seasons={seasons} />).container).toBeEmptyDOMElement();
  });

  it("renders nothing when no episode is watched", () => {
    state.watched = new Set();
    expect(render(<SeriesProgress showId={1} seasons={seasons} />).container).toBeEmptyDOMElement();
  });

  it("counts against the season-count sum, excluding season 0", () => {
    state.watched = keys(23);
    render(<SeriesProgress showId={1} seasons={seasons} />);
    expect(screen.getByText("23 of 62 episodes watched")).toBeInTheDocument();
  });

  it("never shows more watched than exist", () => {
    state.watched = keys(70);
    render(<SeriesProgress showId={1} seasons={seasons} />);
    expect(screen.getByText("62 of 62 episodes watched")).toBeInTheDocument();
  });

  it("ignores season 0 keys and seasons the show does not list", () => {
    state.watched = new Set([...Array.from(keys(18)), "0:1", "0:2", "0:3", "0:4", "0:5", "9:1"]);
    render(<SeriesProgress showId={1} seasons={seasons} />);
    expect(screen.getByText("18 of 62 episodes watched")).toBeInTheDocument();
  });

  it("renders nothing when the show lists no countable episodes", () => {
    expect(render(<SeriesProgress showId={1} seasons={[]} />).container).toBeEmptyDOMElement();
  });
});
