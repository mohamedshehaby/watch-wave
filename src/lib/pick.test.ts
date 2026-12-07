import { describe, expect, it } from "vitest";
import type { MovieDetails, TvShowDetails } from "@/lib/types";
import {
  firstPick, isReleased, matchesPick, nextPick, parsePickQuery, pickGenres, pickKey, shuffle, toPickTitle,
  type PickState, type PickTitle,
} from "@/lib/pick";

const title = (id: number, over: Partial<PickTitle> = {}): PickTitle => ({
  mediaType: "movie", id, title: `T${id}`, overview: "", posterPath: null, backdropPath: null,
  rating: 7, genres: [], year: "2020", runtime: 100, yours: null, ...over,
});
const netflix = { id: 8, name: "Netflix", logoPath: null, priority: 1 };

describe("parsePickQuery", () => {
  it("keeps valid filters and the first value of a repeated one", () => {
    expect(parsePickQuery({ type: "tv", time: "90", genre: "Drama", services: "mine" })).toEqual({
      type: "tv", time: 90, genre: "Drama", services: "mine",
    });
    expect(parsePickQuery({ type: ["movie", "tv"] })).toEqual({ type: "movie" });
  });

  it("drops each invalid value on its own", () => {
    expect(parsePickQuery({ type: "person", time: "45", genre: "", services: "all", page: "2" })).toEqual({});
    expect(parsePickQuery({ type: "movie", time: "090", genre: "x".repeat(51) })).toEqual({ type: "movie" });
  });
});

describe("isReleased", () => {
  it("counts today, not tomorrow, and never an undated title", () => {
    expect(isReleased({ releaseDate: "2026-12-07" }, "2026-12-07")).toBe(true);
    expect(isReleased({ releaseDate: "2026-12-08" }, "2026-12-07")).toBe(false);
    expect(isReleased({ releaseDate: "" }, "2026-12-07")).toBe(false);
  });
});

describe("toPickTitle", () => {
  const movie = { mediaType: "movie", id: 1, title: "M", overview: "", releaseDate: "1999-03-30", rating: 8, genres: ["Action"], posterPath: "/p", backdropPath: "/b", runtime: 136, tagline: "not sent" } as unknown as MovieDetails;
  const show = { ...movie, mediaType: "tv", runtime: undefined, episodeRunTime: null, lastEpisodeRuntime: null } as unknown as TvShowDetails;

  it("sends only what the card shows", () => {
    expect(toPickTitle(movie, null)).toEqual({
      mediaType: "movie", id: 1, title: "M", overview: "", year: "1999", rating: 8, genres: ["Action"],
      posterPath: "/p", backdropPath: "/b", runtime: 136, yours: null,
    });
  });

  it("reads TMDB's 0 minutes as unknown, and falls back to a series' last episode", () => {
    expect(toPickTitle({ ...movie, runtime: 0 }, null).runtime).toBeNull();
    expect(toPickTitle(show, null).runtime).toBeNull();
    expect(toPickTitle({ ...show, lastEpisodeRuntime: 50 }, null).runtime).toBe(50);
    expect(toPickTitle({ ...show, episodeRunTime: 42, lastEpisodeRuntime: 80 }, null).runtime).toBe(42);
  });

  it("cuts a long overview at a word", () => {
    const { overview } = toPickTitle({ ...movie, overview: "word ".repeat(200) }, null);
    expect(overview.length).toBeLessThanOrEqual(281);
    expect(overview).toMatch(/word…$/);
  });
});

describe("matchesPick and pickGenres", () => {
  it("excludes an unknown runtime only under a time filter", () => {
    expect(matchesPick(title(1, { runtime: null }), {})).toBe(true);
    expect(matchesPick(title(1, { runtime: null }), { time: 120 })).toBe(false);
    expect(matchesPick(title(1, { runtime: 90 }), { time: 90 })).toBe(true);
    expect(matchesPick(title(1, { runtime: 91 }), { time: 90 })).toBe(false);
  });

  it("combines type, genre and services; unknown availability is not available", () => {
    const t = title(1, { genres: ["Drama"], yours: [netflix] });
    expect(matchesPick(t, { type: "movie", genre: "Drama", services: "mine" })).toBe(true);
    expect(matchesPick(t, { type: "tv" })).toBe(false);
    expect(matchesPick(t, { genre: "Comedy" })).toBe(false);
    expect(matchesPick(title(1, { yours: [] }), { services: "mine" })).toBe(false);
    expect(matchesPick(title(1), { services: "mine" })).toBe(false);
  });

  it("offers each genre of the chosen type once, A to Z", () => {
    const all = [title(1, { genres: ["Drama", "Action"] }), title(2, { mediaType: "tv", genres: ["Drama", "Comedy"] })];
    expect(pickGenres(all)).toEqual(["Action", "Comedy", "Drama"]);
    expect(pickGenres(all, "tv")).toEqual(["Comedy", "Drama"]);
  });
});

describe("shuffle", () => {
  it("reorders a copy and loses nothing", () => {
    const input = [1, 2, 3, 4];
    expect(shuffle(input, () => 0)).toEqual([2, 3, 4, 1]);
    expect(input).toEqual([1, 2, 3, 4]);
    expect(shuffle(input).sort()).toEqual(input);
  });
});

describe("nextPick", () => {
  const run = (titles: PickTitle[], steps: number) => {
    let state = firstPick(titles);
    const shown = [state.current!.id];
    for (let i = 0; i < steps; i++) {
      state = nextPick(state, titles);
      shown.push(state.current!.id);
    }
    return shown;
  };

  it("shows every match before repeating, and never one twice in a row", () => {
    expect(run([title(1), title(2), title(3)], 6)).toEqual([1, 2, 3, 1, 2, 3, 1]);
    expect(run([title(1), title(2)], 3)).toEqual([1, 2, 1, 2]);
  });

  it("stays on the only match", () => {
    expect(run([title(1)], 2)).toEqual([1, 1, 1]);
  });

  it("keeps its round when a refresh reshuffles the list without the current title", () => {
    let state: PickState = nextPick(firstPick([title(1), title(2), title(3), title(4)]), [title(1), title(2), title(3), title(4)]);
    expect(state.current!.id).toBe(2);
    const refreshed = [title(1), title(4), title(3)];
    const shown: string[] = [];
    for (let i = 0; i < 4; i++) {
      state = nextPick(state, refreshed);
      shown.push(pickKey(state.current!));
    }
    expect(shown).toEqual(["movie:4", "movie:3", "movie:1", "movie:4"]);
  });

  it("tells a movie from a series with the same id", () => {
    const both = [title(1), title(1, { mediaType: "tv" })];
    expect(nextPick(firstPick(both), both).current!.mediaType).toBe("tv");
  });
});
