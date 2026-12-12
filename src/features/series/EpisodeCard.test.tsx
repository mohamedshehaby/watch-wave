import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import EpisodeCard from "@/features/series/EpisodeCard";
import type { Episode } from "@/lib/types";

vi.mock("@/features/series/EpisodeWatchToggle", () => ({ default: () => <input type="checkbox" /> }));
vi.mock("@/features/series/EpisodeSpoilerGate", () => ({ default: () => null }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const episode: Episode = {
  id: 1, name: "A very long episode title that keeps going and going", overview: "",
  episodeNumber: 1, seasonNumber: 1, airDate: null, runtime: null, stillPath: null, rating: 0,
};

describe("EpisodeCard", () => {
  it("reserves room beside the title from sm up, only when the watch checkbox is rendered", () => {
    const { container } = render(<EpisodeCard seriesId={1} episode={episode} />);
    const row = screen.getByText(episode.name).closest("div")!;
    expect(row.className).toContain("sm:group-has-[input]/ep:pe-8");
    expect(row.className).not.toMatch(/(^|\s)sm:pe-8/);
    expect(container.firstElementChild!.className).toContain("group/ep");
  });
});
