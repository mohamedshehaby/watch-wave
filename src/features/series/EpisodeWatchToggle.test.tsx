import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import EpisodeWatchToggle from "@/features/series/EpisodeWatchToggle";

const setEpisode = vi.fn();
let state: { ready: boolean; watched: Set<string> };
vi.mock("@/features/series/useEpisodeWatches", () => ({
  useEpisodeWatches: () => ({ ...state, isPending: false, setEpisode, setSeason: vi.fn() }),
}));

const props = { showId: 1, seasonNumber: 1, episodeNumber: 3 };

beforeEach(() => {
  setEpisode.mockReset();
  state = { ready: true, watched: new Set() };
});

describe("EpisodeWatchToggle", () => {
  it("renders nothing until ready", () => {
    state.ready = false;
    for (const variant of ["card", "page"] as const) {
      const { container } = render(<EpisodeWatchToggle {...props} variant={variant} />);
      expect(container).toBeEmptyDOMElement();
    }
  });

  it("renders nothing for season 0 and episode 0", () => {
    const a = render(<EpisodeWatchToggle {...props} seasonNumber={0} variant="card" />);
    expect(a.container).toBeEmptyDOMElement();
    const b = render(<EpisodeWatchToggle {...props} episodeNumber={0} variant="page" />);
    expect(b.container).toBeEmptyDOMElement();
  });

  it("card: a checkbox named for the episode", () => {
    const { unmount } = render(<EpisodeWatchToggle {...props} variant="card" />);
    expect(screen.getByRole("checkbox", { name: "Mark episode 3 as watched" })).not.toBeChecked();
    unmount();
    state.watched = new Set(["1:3"]);
    render(<EpisodeWatchToggle {...props} variant="card" />);
    expect(screen.getByRole("checkbox", { name: "Mark episode 3 as watched" })).toBeChecked();
  });

  it("card: clicking sets the opposite state", () => {
    const { unmount } = render(<EpisodeWatchToggle {...props} variant="card" />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(setEpisode).toHaveBeenCalledWith(1, 3, true);
    unmount();
    state.watched = new Set(["1:3"]);
    render(<EpisodeWatchToggle {...props} variant="card" />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(setEpisode).toHaveBeenLastCalledWith(1, 3, false);
  });

  it("page: reads Mark as watched, then Watched", () => {
    const { unmount } = render(<EpisodeWatchToggle {...props} variant="page" />);
    expect(screen.getByRole("button", { name: "Mark as watched" })).toHaveAttribute("aria-pressed", "false");
    unmount();
    state.watched = new Set(["1:3"]);
    render(<EpisodeWatchToggle {...props} variant="page" />);
    expect(screen.getByRole("button", { name: "Watched" })).toHaveAttribute("aria-pressed", "true");
  });
});
