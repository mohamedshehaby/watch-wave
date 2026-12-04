import { describe, expect, it } from "vitest";
import {
  airedEpisodes,
  isAired,
  nextEpisodeToWatch,
  nextSeasonWithEpisodes,
  todayIso,
  type AirableEpisode,
} from "./nextEpisode";

const TODAY = "2026-12-02";
const eps = (...n: number[]) => n.map((episodeNumber) => ({ episodeNumber, airDate: "2020-01-01" }));
const s = (seasonNumber: number, episodes: AirableEpisode[]) => ({ seasonNumber, episodes });
const last = { seasonNumber: 1, episodeNumber: 2 };

describe("nextEpisode", () => {
  it("treats an episode airing today as aired; a future or missing date as not", () => {
    expect(isAired("2026-12-02", TODAY)).toBe(true);
    expect(isAired("2026-12-03", TODAY)).toBe(false);
    expect(isAired(null, TODAY)).toBe(false);
    expect(isAired("", TODAY)).toBe(false);
    expect(todayIso(new Date("2026-12-02T23:59:59Z"))).toBe("2026-12-02");
  });
  it("airedEpisodes: a dated episode follows its date", () => {
    const e = [
      { episodeNumber: 1, airDate: "2026-12-01" },
      { episodeNumber: 2, airDate: "2026-12-03" },
    ];
    expect(airedEpisodes(e, TODAY, null).map((x) => x.episodeNumber)).toEqual([1]);
  });
  it("airedEpisodes: an undated episode counts when a later episode has aired", () => {
    const e = [
      { episodeNumber: 1, airDate: null },
      { episodeNumber: 2, airDate: "2020-01-01" },
      { episodeNumber: 3, airDate: null },
    ];
    expect(airedEpisodes(e, TODAY, null).map((x) => x.episodeNumber)).toEqual([1, 2]);
  });
  it("airedEpisodes: an undated episode before only future episodes is not aired", () => {
    const e = [
      { episodeNumber: 1, airDate: null },
      { episodeNumber: 2, airDate: "2027-01-01" },
    ];
    expect(airedEpisodes(e, TODAY, null)).toEqual([]);
  });
  it("airedEpisodes: an all-undated season follows the season's own air date", () => {
    const e = [
      { episodeNumber: 1, airDate: null },
      { episodeNumber: 2, airDate: "" },
    ];
    expect(airedEpisodes(e, TODAY, "1999-05-01")).toHaveLength(2);
    expect(airedEpisodes(e, TODAY, "2027-05-01")).toEqual([]);
    expect(airedEpisodes(e, TODAY, null)).toEqual([]);
  });
  it("nextSeasonWithEpisodes skips empty seasons, ignores list order, never returns season 0", () => {
    const seasons = [
      { seasonNumber: 0, episodeCount: 5 },
      { seasonNumber: 3, episodeCount: 8 },
      { seasonNumber: 2, episodeCount: 0 },
      { seasonNumber: 1, episodeCount: 10 },
    ];
    expect(nextSeasonWithEpisodes(seasons, 1)).toBe(3);
    expect(nextSeasonWithEpisodes(seasons, -1)).toBe(1);
    expect(nextSeasonWithEpisodes(seasons, 3)).toBeNull();
  });
  it("returns the next episode of the same season", () =>
    expect(nextEpisodeToWatch(last, [s(1, eps(1, 2, 3))], TODAY)).toEqual({ seasonNumber: 1, episodeNumber: 3, airDate: "2020-01-01" }));
  it("follows the real list across a numbering gap", () =>
    expect(nextEpisodeToWatch(last, [s(1, eps(1, 2, 4))], TODAY)).toEqual({ seasonNumber: 1, episodeNumber: 4, airDate: "2020-01-01" }));
  it("works when the last watched episode is no longer in the list", () =>
    expect(nextEpisodeToWatch(last, [s(1, eps(1, 3))], TODAY)).toEqual({ seasonNumber: 1, episodeNumber: 3, airDate: "2020-01-01" }));
  it("skips episodes with no air date or a future one", () =>
    expect(
      nextEpisodeToWatch(
        last,
        [s(1, [...eps(1, 2), { episodeNumber: 3, airDate: null }, { episodeNumber: 4, airDate: "2027-01-01" }, { episodeNumber: 5, airDate: "2026-12-02" }])],
        TODAY,
      ),
    ).toEqual({ seasonNumber: 1, episodeNumber: 5, airDate: "2026-12-02" }));
  it("rolls to the first aired episode (>= 1) of the next season supplied", () =>
    expect(nextEpisodeToWatch(last, [s(3, eps(0, 1, 2)), s(1, eps(1, 2))], TODAY)).toEqual({ seasonNumber: 3, episodeNumber: 1, airDate: "2020-01-01" }));
  it("ignores season 0 and earlier seasons", () =>
    expect(
      nextEpisodeToWatch({ seasonNumber: 2, episodeNumber: 1 }, [s(0, eps(1, 2)), s(1, eps(1, 2, 3)), s(2, eps(1))], TODAY),
    ).toBeNull());
  it("returns null when nothing aired is left", () => {
    expect(nextEpisodeToWatch(last, [s(1, eps(1, 2))], TODAY)).toBeNull();
    expect(nextEpisodeToWatch(last, [s(1, eps(1, 2)), s(2, [{ episodeNumber: 1, airDate: "2027-05-01" }])], TODAY)).toBeNull();
    expect(nextEpisodeToWatch(last, [], TODAY)).toBeNull();
  });
});
