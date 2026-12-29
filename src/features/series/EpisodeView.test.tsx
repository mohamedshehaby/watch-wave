import { describe, expect, it, vi } from "vitest";
vi.mock("@/features/series/EpisodeWatchToggle", () => ({ default: () => null }));
import { episodeStill, findEpisodeNeighbours } from "@/features/series/EpisodeView";

// findEpisodeNeighbours is exported specifically so this arithmetic can be
// unit-tested without spinning up the async server component and mocking
// TMDB fetches end to end.
describe("findEpisodeNeighbours", () => {
  it("returns the surrounding episode numbers for a contiguous season", () => {
    const episodes = [{ episodeNumber: 1 }, { episodeNumber: 2 }, { episodeNumber: 3 }];
    expect(findEpisodeNeighbours(episodes, 2)).toEqual({ previous: 1, next: 3 });
  });

  it("has no previous on the first episode and no next on the last", () => {
    const episodes = [{ episodeNumber: 1 }, { episodeNumber: 2 }, { episodeNumber: 3 }];
    expect(findEpisodeNeighbours(episodes, 1)).toEqual({ previous: null, next: 2 });
    expect(findEpisodeNeighbours(episodes, 3)).toEqual({ previous: 2, next: null });
  });

  it("uses the neighbouring entries' own episode numbers for a non-contiguous season", () => {
    // Episodes [1, 2, 4, 5]: episode 2's next is 4, not the arithmetic (and
    // nonexistent) "3". This is the exact shape a gap or specials-in-season
    // TMDB data produces.
    const episodes = [
      { episodeNumber: 1 },
      { episodeNumber: 2 },
      { episodeNumber: 4 },
      { episodeNumber: 5 },
    ];
    expect(findEpisodeNeighbours(episodes, 2)).toEqual({ previous: 1, next: 4 });
    expect(findEpisodeNeighbours(episodes, 4)).toEqual({ previous: 2, next: 5 });
  });

  it("returns no neighbours when the current episode isn't in the list, rather than guessing", () => {
    const episodes = [{ episodeNumber: 1 }, { episodeNumber: 2 }, { episodeNumber: 4 }];
    expect(findEpisodeNeighbours(episodes, 3)).toEqual({ previous: null, next: null });
  });

  it("returns no neighbours for a single-episode season", () => {
    expect(findEpisodeNeighbours([{ episodeNumber: 1 }], 1)).toEqual({
      previous: null,
      next: null,
    });
  });

  it("ignores unroutable episode 0 entries, mirroring EpisodeList's own filter", () => {
    // Episode 0 (specials) is unroutable: EpisodeList filters episodeNumber
    // >= 1 and EpisodeView's route guard 404s on number < 1. If episode 0
    // were treated as a real neighbour, viewing episode 1 would render a
    // "previous" link to /episode/0, which 404s on click.
    const episodes = [{ episodeNumber: 0 }, { episodeNumber: 1 }, { episodeNumber: 2 }];
    expect(findEpisodeNeighbours(episodes, 1)).toEqual({ previous: null, next: 2 });
  });
});

describe("episodeStill", () => {
  it("gives phones the 1280px still and wider screens the original", () => {
    expect(episodeStill("/still.jpg")).toEqual({
      narrow: "https://image.tmdb.org/t/p/w1280/still.jpg",
      wide: "https://image.tmdb.org/t/p/original/still.jpg",
    });
  });

  it("is null for an episode without a still", () => {
    expect(episodeStill(null)).toBeNull();
  });
});
