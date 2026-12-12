import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Episode } from "@/lib/types";

const state = vi.hoisted(() => ({
  preferences: undefined as { hideSpoilers: boolean } | undefined,
  ready: true,
  watched: new Set<string>(),
}));
vi.mock("@/hooks/usePreferences", () => ({ usePreferences: () => state.preferences }));
vi.mock("@/features/series/useEpisodeWatches", () => ({
  useEpisodeWatches: () => ({ ready: state.ready, watched: state.watched, isPending: false, setEpisode: vi.fn(), setSeason: vi.fn() }),
}));
vi.mock("@/features/series/EpisodeWatchToggle", () => ({ default: () => null }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

import EpisodeCard from "@/features/series/EpisodeCard";
import EpisodeSpoilerGate from "@/features/series/EpisodeSpoilerGate";

const episode: Episode = {
  id: 1, name: "The Kingsroad", overview: "Something happens.", episodeNumber: 2, seasonNumber: 1,
  airDate: "2011-04-24", runtime: 56, stillPath: "/still.jpg", rating: 8,
};
const card = (e: Episode = episode) => render(<EpisodeCard seriesId={1399} episode={e} />);
const gate = (container: HTMLElement) => container.querySelector("[data-spoiler-gate]");

beforeEach(() => {
  state.preferences = { hideSpoilers: true };
  state.ready = true;
  state.watched = new Set();
});

describe("EpisodeCard and hide spoilers", () => {
  it("off: exactly the signed-out markup", () => {
    state.preferences = undefined;
    state.ready = false;
    const signedOut = card().container.innerHTML;
    state.preferences = { hideSpoilers: false };
    state.ready = true;
    const off = card().container.innerHTML;
    expect(off).toBe(signedOut);
    expect(signedOut).not.toContain("data-spoiler-gate");
    expect(screen.queryByRole("button", { name: "Show episode 2" })).toBeNull();
  });

  it("on, unwatched: a gate before the link that hides the link's still and overview, and Show reveals this episode", async () => {
    const { container } = card();
    const el = gate(container)!;
    // The hiding is CSS on the gate itself; the card's own markup is the same as without it.
    expect(el.className).toContain("[&~a_img]:blur-xl");
    expect(el.className).toContain("[&~a_p]:hidden");
    expect(el.nextElementSibling?.tagName).toBe("A");
    expect(el.closest("a")).toBeNull();
    const link = container.querySelector("a")!;
    expect(link.querySelectorAll("img")).toHaveLength(1);
    expect(link.querySelectorAll("p")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Show episode 2" }));
    expect(gate(container)).toBeNull();
    expect(screen.getByText("Something happens.")).toBeInTheDocument();
  });

  it("on, watched: nothing is hidden", () => {
    state.watched = new Set(["1:2"]);
    expect(gate(card().container)).toBeNull();
  });

  it("shows rather than hides until both the preference and the watched episodes have loaded", () => {
    state.ready = false;
    expect(gate(card().container)).toBeNull();
    state.ready = true;
    state.preferences = undefined;
    expect(gate(card().container)).toBeNull();
  });

  it("never gates a special, or an episode with nothing to hide", () => {
    expect(gate(card({ ...episode, seasonNumber: 0 }).container)).toBeNull();
    expect(gate(card({ ...episode, overview: "", stillPath: null }).container)).toBeNull();
  });
});

describe("EpisodeSpoilerGate on the episode page", () => {
  it("says what is hidden, hides the overview after it and the section's still, until Show", async () => {
    const { container } = render(
      <section>
        <EpisodeSpoilerGate showId={1399} seasonNumber={1} episodeNumber={2} variant="page" />
      </section>,
    );
    expect(screen.getByText("The image and description are hidden to avoid spoilers.")).toBeInTheDocument();
    expect(gate(container)!.className).toContain("[&~p]:hidden");
    expect(gate(container)!.className).toContain("[section:has(&)_img]:blur-3xl");
    await userEvent.click(screen.getByRole("button", { name: "Show episode 2" }));
    expect(container.querySelector("section")!.innerHTML).toBe("");
  });
});
