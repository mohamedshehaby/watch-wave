import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import EpisodeCard from "@/features/series/EpisodeCard";
import type { Episode } from "@/lib/types";

vi.mock("@/features/series/EpisodeWatchToggle", () => ({ default: () => <input type="checkbox" /> }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const episode: Episode = {
  id: 1, name: "A very long episode title that keeps going and going", overview: "",
  episodeNumber: 1, seasonNumber: 1, airDate: null, runtime: null, stillPath: null, rating: 0,
};

describe("EpisodeCard", () => {
  it("reserves room for the corner watch checkbox beside the title from sm up", () => {
    render(<EpisodeCard seriesId={1} episode={episode} />);
    const row = screen.getByText(episode.name).parentElement!;
    expect(row.className).toContain("sm:pr-8");
  });
});
