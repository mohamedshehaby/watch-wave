import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SeasonProgress from "@/features/series/SeasonProgress";

const setSeason = vi.fn();
let state: { ready: boolean; watched: Set<string>; isPending?: boolean };
vi.mock("@/features/series/useEpisodeWatches", () => ({
  useEpisodeWatches: () => ({ isPending: false, ...state, setEpisode: vi.fn(), setSeason }),
}));

const eps = [
  { episodeNumber: 0, airDate: "2020-01-01" },
  { episodeNumber: 1, airDate: "2020-01-01" },
  { episodeNumber: 2, airDate: "2020-01-01" },
  { episodeNumber: 3, airDate: "2020-01-01" },
  { episodeNumber: 4, airDate: "2027-01-01" },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-12-02T12:00:00Z");
  setSeason.mockReset();
  state = { ready: true, watched: new Set() };
});
afterEach(() => vi.useRealTimers());

describe("SeasonProgress", () => {
  it("renders nothing until ready, for season 0, and with no listed episodes", () => {
    state.ready = false;
    expect(render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate="2020-01-01" episodes={eps} />).container).toBeEmptyDOMElement();
    state.ready = true;
    expect(render(<SeasonProgress showId={1} seasonNumber={0} seasonAirDate="2020-01-01" episodes={eps} />).container).toBeEmptyDOMElement();
    expect(
      render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate="2020-01-01" episodes={[eps[0]]} />).container,
    ).toBeEmptyDOMElement();
  });

  it("counts listed episodes only", () => {
    state.watched = new Set(["1:1", "1:0"]);
    render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate="2020-01-01" episodes={eps} />);
    expect(screen.getByText("1 of 4 watched")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "1");
    expect(bar).toHaveAttribute("aria-valuemax", "4");
  });

  it("marks only aired episodes", () => {
    render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate="2020-01-01" episodes={eps} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark season watched" }));
    expect(setSeason).toHaveBeenCalledWith(1, [1, 2, 3], true);
  });

  const undated = [1, 2].map((episodeNumber) => ({ episodeNumber, airDate: null }));
  it("lets an old season of undated episodes be bulk-marked", () => {
    render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate="1999-05-01" episodes={undated} />);
    const b = screen.getByRole("button", { name: "Mark season watched" });
    expect(b).toBeEnabled();
    fireEvent.click(b);
    expect(setSeason).toHaveBeenCalledWith(1, [1, 2], true);
  });

  it.each([[null], ["2027-05-01"]])("keeps an announced season (season date %s) of undated episodes unmarkable", (d) => {
    render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate={d} episodes={undated} />);
    const b = screen.getByRole("button", { name: "Mark season watched" });
    expect(b).toBeDisabled();
    fireEvent.click(b);
    expect(setSeason).not.toHaveBeenCalled();
  });

  it("offers Mark season unwatched once every aired episode is watched", () => {
    state.watched = new Set(["1:1", "1:2", "1:3"]);
    render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate="2020-01-01" episodes={eps} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark season unwatched" }));
    expect(setSeason).toHaveBeenCalledWith(1, [1, 2, 3, 4], false);
  });

  it("marks the bulk button aria-disabled while pending and ignores a second click", () => {
    state.isPending = true;
    render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate="2020-01-01" episodes={eps} />);
    const button = screen.getByRole("button", { name: "Mark season watched" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(setSeason).not.toHaveBeenCalled();
  });

  it("disables Mark season watched when nothing has aired", () => {
    const future = [1, 2].map((episodeNumber) => ({ episodeNumber, airDate: "2027-01-01" }));
    render(<SeasonProgress showId={1} seasonNumber={1} seasonAirDate="2020-01-01" episodes={future} />);
    expect(screen.getByRole("button", { name: "Mark season watched" })).toBeDisabled();
  });
});
