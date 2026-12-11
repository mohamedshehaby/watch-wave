import { describe, expect, it } from "vitest";
import {
  MAX_MOVIES,
  MAX_SEASON_FETCHES,
  MAX_SEASONS_PER_SHOW,
  MAX_SHOWS,
  capNote,
  computeHours,
  countStats,
  estimateNote,
  failedNote,
  genreTitles,
  hoursNotes,
  missingNote,
  monthBuckets,
  nextHistoryHref,
  nextStatsHref,
  parseStatsYear,
  periodRange,
  planFetches,
  rankGenres,
  ratingHistogram,
  seasonKey,
  splitHours,
  topSeries,
  yearOptions,
  type EpisodeRow,
  type Fetched,
  type StatsRows,
  type WatchedRow,
} from "@/lib/stats";

const at = (iso: string) => new Date(iso);
const movie = (tmdbId: number, iso = "2026-06-01T12:00:00Z"): WatchedRow => ({ mediaType: "movie", tmdbId, updatedAt: at(iso) });
const show = (tmdbId: number, iso = "2026-06-01T12:00:00Z"): WatchedRow => ({ mediaType: "tv", tmdbId, updatedAt: at(iso) });
const ep = (showId: number, seasonNumber: number, episodeNumber: number, iso = "2026-06-01T12:00:00Z"): EpisodeRow => ({
  showId, seasonNumber, episodeNumber, watchedAt: at(iso),
});
const rows = (over: Partial<StatsRows> = {}): StatsRows => ({
  watched: [], episodes: [], ratings: [], topRated: [], favorites: 0, ...over,
});
const fetched = (over: Partial<Fetched> = {}): Fetched => ({ movies: new Map(), shows: new Map(), seasons: new Map(), ...over });
const season = (runtimes: (number | null)[]) => runtimes.map((runtime, i) => ({ episodeNumber: i + 1, runtime }));
const hours = (r: StatsRows, f: Fetched) => computeHours(r, planFetches(r), f);

describe("TMDB caps", () => {
  it("stay at 200 movies, 60 shows, 3 seasons per show and 60 seasons", () => {
    expect([MAX_MOVIES, MAX_SHOWS, MAX_SEASONS_PER_SHOW, MAX_SEASON_FETCHES]).toEqual([200, 60, 3, 60]);
  });
});

describe("parseStatsYear", () => {
  it("accepts all and any year from 2000 to the current one", () => {
    expect(parseStatsYear("all", 2026)).toBe("all");
    expect(parseStatsYear("2025", 2026)).toBe(2025);
    expect(parseStatsYear("2000", 2026)).toBe(2000);
    expect(parseStatsYear("2026", 2026)).toBe(2026);
  });

  it.each([undefined, "", "1999", "2027", "abc", "02025", " 2025", "2025.0", "ALL", ["2025"]])(
    "falls back to the current year for %j",
    (raw) => expect(parseStatsYear(raw, 2026)).toBe(2026),
  );
});

describe("periodRange", () => {
  it("is unbounded for all time", () => expect(periodRange("all")).toBeUndefined());

  it("spans the UTC calendar year", () => {
    expect(periodRange(2026)).toEqual({ gte: at("2026-01-01T00:00:00.000Z"), lt: at("2027-01-01T00:00:00.000Z") });
  });

  it("puts 23:30 on 31 Dec in UTC-5 into the next year", () => {
    const mark = at("2025-12-31T23:30:00-05:00");
    const y2025 = periodRange(2025)!;
    const y2026 = periodRange(2026)!;
    expect(mark >= y2025.gte && mark < y2025.lt).toBe(false);
    expect(mark >= y2026.gte && mark < y2026.lt).toBe(true);
  });
});

describe("yearOptions", () => {
  it("runs from the current year down to the oldest year with data", () => {
    expect(yearOptions(2023, 2026)).toEqual([2026, 2025, 2024, 2023]);
  });
  it("always holds the current year", () => {
    expect(yearOptions(null, 2026)).toEqual([2026]);
    expect(yearOptions(2027, 2026)).toEqual([2026]);
  });
  it("never goes below 2000", () => expect(yearOptions(1995, 2001)).toEqual([2001, 2000]));
});

describe("countStats", () => {
  it("counts each metric from its own rows", () => {
    const r = rows({
      watched: [movie(1), movie(2), show(10)],
      episodes: [ep(10, 1, 1), ep(10, 1, 2), ep(20, 3, 1)],
      ratings: [8],
      favorites: 4,
    });
    expect(countStats(r)).toEqual({
      movies: 2, episodes: 3, seriesStarted: 2, seriesFinished: 1, ratings: 1, favorites: 4,
    });
  });
});

describe("ratingHistogram", () => {
  it("bins 1-10, keeps empty bins and rounds the mean to one decimal", () => {
    expect(ratingHistogram([8, 8, 10, 1])).toEqual({ bins: [1, 0, 0, 0, 0, 0, 0, 2, 0, 1], total: 4, mean: 6.8 });
  });
  it("has no mean without ratings", () => {
    expect(ratingHistogram([])).toEqual({ bins: Array(10).fill(0), total: 0, mean: null });
  });
});

describe("monthBuckets", () => {
  it("buckets episodes and movies by UTC month and ignores finished series", () => {
    const months = monthBuckets(
      rows({
        episodes: [ep(1, 1, 1, "2026-01-31T23:30:00-05:00"), ep(1, 1, 2, "2026-01-15T00:00:00Z")],
        watched: [movie(5, "2026-12-31T23:59:59Z"), show(9, "2026-03-01T00:00:00Z")],
      }),
    );
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ episodes: 1, movies: 0 });
    expect(months[1]).toEqual({ episodes: 1, movies: 0 });
    expect(months[2]).toEqual({ episodes: 0, movies: 0 });
    expect(months[11]).toEqual({ episodes: 0, movies: 1 });
  });
});

describe("rankGenres", () => {
  it("counts titles per genre, breaks ties by name and folds the rest into Other", () => {
    const titles = [
      ["Drama", "Crime", "Drama"],
      ["Drama", "Comedy"],
      ["Western"],
      ["Action"], ["Animation"], ["Family"], ["History"], ["Music"], ["Mystery"],
    ];
    expect(rankGenres(titles)).toEqual([
      { name: "Drama", count: 2 },
      { name: "Action", count: 1 },
      { name: "Animation", count: 1 },
      { name: "Comedy", count: 1 },
      { name: "Crime", count: 1 },
      { name: "Family", count: 1 },
      { name: "History", count: 1 },
      { name: "Music", count: 1 },
      { name: "Other", count: 2 },
    ]);
  });
  it("counts each title once in Other, however many of its genres fall there", () => {
    const top = ["Action", "Animation", "Comedy", "Crime", "Drama", "Family", "History", "Music"];
    const titles = [...top.map((g) => [g]), ...top.map((g) => [g]), ["Mystery", "Western"], ["Action", "War"]];
    expect(rankGenres(titles)).toEqual([
      { name: "Action", count: 3 },
      ...top.slice(1).map((name) => ({ name, count: 2 })),
      { name: "Other", count: 2 },
    ]);
  });
  it("needs no Other for eight genres or fewer", () => {
    expect(rankGenres([["Drama"], ["Drama", "Crime"]])).toEqual([
      { name: "Drama", count: 2 },
      { name: "Crime", count: 1 },
    ]);
  });
});

describe("planFetches", () => {
  it(`fetches the newest ${MAX_MOVIES} movies`, () => {
    const watched = Array.from({ length: MAX_MOVIES + 5 }, (_, i) => movie(i + 1));
    const plan = planFetches(rows({ watched }));
    expect(plan.movies).toEqual(watched.slice(0, MAX_MOVIES).map((m) => m.tmdbId));
    expect(plan.totals).toEqual({ movies: MAX_MOVIES + 5, shows: 0 });
  });

  it(`fetches at most ${MAX_SHOWS} shows, started or finished, newest activity first, each once`, () => {
    const episodes = Array.from({ length: MAX_SHOWS + 4 }, (_, i) =>
      ep(1000 + i, 1, 1, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()),
    );
    const finished = [show(1063, "2026-05-01T00:00:00Z"), show(7, "2026-04-01T00:00:00Z")];
    const plan = planFetches(rows({ episodes, watched: finished }));
    expect(plan.shows).toHaveLength(MAX_SHOWS);
    expect(plan.shows.slice(0, 3)).toEqual([1063, 7, 1062]);
    expect(new Set(plan.shows).size).toBe(MAX_SHOWS);
    expect(plan.shows).not.toContain(1000);
    expect(plan.totals).toEqual({ movies: 0, shows: MAX_SHOWS + 5 });
  });

  it("fetches each show's three most-watched seasons, then stops at 60 seasons overall", () => {
    const one = [
      ...[1, 2].map((e) => ep(1, 1, e)),
      ...[1, 2, 3, 4].map((e) => ep(1, 2, e)),
      ep(1, 3, 1),
      ...[1, 2, 3].map((e) => ep(1, 4, e)),
    ];
    expect(planFetches(rows({ episodes: one })).seasons).toEqual([
      { showId: 1, seasonNumber: 2 },
      { showId: 1, seasonNumber: 4 },
      { showId: 1, seasonNumber: 1 },
    ]);

    const many = Array.from({ length: 25 }, (_, s) =>
      [1, 2, 3].map((n) => ep(100 + s, n, 1, new Date(Date.UTC(2026, 0, 1, 0, 25 - s)).toISOString())),
    ).flat();
    const seasons = planFetches(rows({ episodes: many })).seasons;
    expect(seasons).toHaveLength(MAX_SEASON_FETCHES);
    expect(seasons[0]).toEqual({ showId: 100, seasonNumber: 1 });
    expect(seasons.at(-1)).toEqual({ showId: 119, seasonNumber: 3 });
  });
});

describe("capNote", () => {
  const many = (n: number, make: (id: number) => WatchedRow) => Array.from({ length: n }, (_, i) => make(i + 1));

  it("is null when nothing was left out", () => {
    expect(capNote(planFetches(rows({ watched: [movie(1), show(2)] })))).toBeNull();
  });

  it("names the caps that left titles out", () => {
    const watched = [...many(MAX_MOVIES + 1, movie), ...many(MAX_SHOWS + 1, (id) => show(1000 + id))];
    expect(capNote(planFetches(rows({ watched })))).toBe("Based on your 200 most recent movies and 60 most recent series.");
    expect(capNote(planFetches(rows({ watched: many(MAX_MOVIES + 1, movie) })))).toBe("Based on your 200 most recent movies.");
  });

  it("only names series for the series row", () => {
    const watched = [...many(MAX_MOVIES + 1, movie), ...many(MAX_SHOWS + 1, (id) => show(1000 + id))];
    expect(capNote(planFetches(rows({ watched })), true)).toBe("Based on your 60 most recent series.");
    expect(capNote(planFetches(rows({ watched: many(MAX_MOVIES + 1, movie) })), true)).toBeNull();
  });
});

describe("computeHours", () => {
  it("sums exact movie runtimes; a movie TMDB returned without one has no runtime, a failed lookup failed", () => {
    const r = rows({ watched: [movie(1), movie(2), movie(3)] });
    const f = fetched({ movies: new Map([[1, { runtime: 120, genres: [] }], [2, { runtime: null, genres: [] }]]) });
    expect(hours(r, f)).toMatchObject({ minutes: 120, movies: 3, missingMovies: 1, failedMovies: 1, estimatedMovies: 0 });
  });

  it("counts everything as failed, and nothing as missing, when every lookup failed", () => {
    const r = rows({ watched: [movie(1), movie(2), show(9)], episodes: [ep(7, 1, 1), ep(7, 1, 2), ep(8, 2, 1)] });
    expect(hours(r, fetched())).toEqual({
      minutes: 0, movies: 2, episodes: 3,
      estimatedMovies: 0, estimatedEpisodes: 0, missingMovies: 0, missingEpisodes: 0, failedMovies: 2, failedEpisodes: 3,
    });
  });

  it("tells an episode TMDB returned without any runtime apart from one whose lookups failed", () => {
    const r = rows({ episodes: [ep(2, 1, 1), ep(3, 1, 1), ep(4, 1, 1), ep(5, 1, 1)] });
    const f = fetched({
      // Show 2: season and details came back without a runtime. Shows 3-5: the season lookup failed;
      // show 3's details came back without one, show 4's failed too, show 5's carry an episodeRunTime.
      seasons: new Map([[seasonKey(2, 1), season([null])]]),
      shows: new Map([
        [2, { episodeRunTime: null, genres: [] }],
        [3, { episodeRunTime: null, genres: [] }],
        [5, { episodeRunTime: 40, genres: [] }],
      ]),
    });
    expect(hours(r, f)).toMatchObject({ minutes: 40, estimatedEpisodes: 1, missingEpisodes: 1, failedEpisodes: 2 });
  });

  it("estimates a show whose seasons the season budget left out at the fetched shows' mean", () => {
    // Shows 1-20 use up the 60 season lookups (3 seasons each, newest activity first); show 21 is still in
    // the plan, but none of its seasons is, and its details carry no episodeRunTime.
    const minute = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, 59 - i)).toISOString();
    const episodes = [
      ...Array.from({ length: 20 }, (_, i) => [1, 2, 3].map((n) => ep(i + 1, n, 1, minute(i)))).flat(),
      ep(21, 1, 1, minute(30)),
    ];
    const plan = planFetches(rows({ episodes }));
    expect(plan.shows).toContain(21);
    expect(plan.seasons.some((s) => s.showId === 21)).toBe(false);
    const f = fetched({
      seasons: new Map(plan.seasons.map((s) => [seasonKey(s.showId, s.seasonNumber), season([30])])),
      shows: new Map([[21, { episodeRunTime: null, genres: [] }]]),
    });
    expect(computeHours(rows({ episodes }), plan, f)).toMatchObject({
      minutes: 60 * 30 + 30, estimatedEpisodes: 1, missingEpisodes: 0, failedEpisodes: 0,
    });
  });

  it(`estimates movies past the ${MAX_MOVIES}-movie cap at the fetched mean`, () => {
    const watched = Array.from({ length: MAX_MOVIES + 2 }, (_, i) => movie(i + 1));
    const f = fetched({ movies: new Map(watched.slice(0, MAX_MOVIES).map((m, i) => [m.tmdbId, { runtime: i % 2 ? 100 : 120, genres: [] }])) });
    expect(hours(rows({ watched }), f)).toMatchObject({ minutes: (MAX_MOVIES + 2) * 110, estimatedMovies: 2, missingMovies: 0 });
  });

  it("takes an episode's own runtime when its season was fetched", () => {
    const r = rows({ episodes: [ep(1, 1, 1), ep(1, 1, 2)] });
    const f = fetched({ seasons: new Map([[seasonKey(1, 1), season([50, 70])]]) });
    expect(hours(r, f)).toMatchObject({ minutes: 120, episodes: 2, estimatedEpisodes: 0, missingEpisodes: 0 });
  });

  it("falls back to the show's mean from its fetched seasons, beyond the per-show cap or a missing episode", () => {
    const r = rows({
      episodes: [
        ...[1, 2].map((e) => ep(1, 1, e)),
        ...[1, 2].map((e) => ep(1, 2, e)),
        ...[1, 2].map((e) => ep(1, 3, e)),
        ep(1, 4, 1),
        ep(1, 1, 9),
      ],
    });
    const f = fetched({
      seasons: new Map([
        [seasonKey(1, 1), season([40, 60])],
        [seasonKey(1, 2), season([40, 60])],
        [seasonKey(1, 3), season([null, null])],
      ]),
      shows: new Map([[1, { episodeRunTime: 99, genres: [] }]]),
    });
    // 4 exact (200 min); season 3's two, season 4's one and S1E9 use the show mean of 50.
    expect(hours(r, f)).toMatchObject({ minutes: 200 + 4 * 50, estimatedEpisodes: 4, missingEpisodes: 0 });
  });

  it("falls back to the show's episodeRunTime, then counts the episode as missing", () => {
    const r = rows({ episodes: [ep(1, 1, 1), ep(2, 1, 1)] });
    const f = fetched({
      seasons: new Map([[seasonKey(1, 1), season([null])], [seasonKey(2, 1), season([null])]]),
      shows: new Map([[1, { episodeRunTime: 45, genres: [] }], [2, { episodeRunTime: null, genres: [] }]]),
    });
    expect(hours(r, f)).toMatchObject({ minutes: 45, estimatedEpisodes: 1, missingEpisodes: 1 });
  });

  it(`estimates shows past the ${MAX_SHOWS}-show cap at the mean runtime of the fetched shows`, () => {
    const episodes = Array.from({ length: MAX_SHOWS + 1 }, (_, i) =>
      ep(i + 1, 1, 1, new Date(Date.UTC(2026, 0, 1, 0, MAX_SHOWS - i)).toISOString()),
    );
    const f = fetched({
      shows: new Map(episodes.slice(0, MAX_SHOWS).map((e, i) => [e.showId, { episodeRunTime: i % 2 ? 20 : 40, genres: [] }])),
    });
    // 60 in-cap episodes at their show's runtime (30 x 40 + 30 x 20), one past-cap episode at the 30-minute mean.
    expect(hours(rows({ episodes }), f)).toMatchObject({ minutes: 1800 + 30, estimatedEpisodes: MAX_SHOWS + 1, missingEpisodes: 0 });
  });

  it("adds no hours for a series marked watched without ticked episodes, and counts a series with both once", () => {
    const r = rows({ watched: [show(1), show(2)], episodes: [ep(2, 1, 1)] });
    const f = fetched({
      seasons: new Map([[seasonKey(2, 1), season([30])]]),
      shows: new Map([[1, { episodeRunTime: 60, genres: [] }], [2, { episodeRunTime: 60, genres: [] }]]),
    });
    expect(hours(r, f)).toMatchObject({ minutes: 30, episodes: 1, estimatedEpisodes: 0, missingEpisodes: 0 });
  });
});

describe("hours notes", () => {
  const base = {
    minutes: 0, movies: 0, episodes: 0, estimatedMovies: 0, estimatedEpisodes: 0,
    missingMovies: 0, missingEpisodes: 0, failedMovies: 0, failedEpisodes: 0,
  };

  it("says how many rows use an average runtime, or nothing when all are exact", () => {
    expect(estimateNote({ ...base, episodes: 2000, estimatedEpisodes: 140 })).toBe(
      "Estimated: 140 of 2,000 episodes use an average runtime.",
    );
    expect(estimateNote({ ...base, episodes: 2000, estimatedEpisodes: 140, movies: 1, estimatedMovies: 1 })).toBe(
      "Estimated: 140 of 2,000 episodes and 1 of 1 movie use an average runtime.",
    );
    expect(estimateNote({ ...base, episodes: 3, estimatedEpisodes: 1 })).toBe(
      "Estimated: 1 of 3 episodes uses an average runtime.",
    );
    expect(estimateNote(base)).toBeNull();
  });

  it("says how many rows had no runtime", () => {
    expect(missingNote({ ...base, missingMovies: 3, missingEpisodes: 12 })).toBe(
      "3 movies and 12 episodes had no runtime and are not counted.",
    );
    expect(missingNote({ ...base, missingMovies: 1 })).toBe("1 movie had no runtime and is not counted.");
    expect(missingNote(base)).toBeNull();
  });

  it("says how many rows could not be loaded", () => {
    expect(failedNote({ ...base, failedMovies: 2, failedEpisodes: 1 })).toBe(
      "2 movies and 1 episode could not be loaded and are not counted.",
    );
    expect(failedNote({ ...base, failedEpisodes: 1 })).toBe("1 episode could not be loaded and is not counted.");
    expect(failedNote(base)).toBeNull();
  });

  it("explains the tilde with estimates and failed lookups, and lists every note in the muted line", () => {
    const h = { ...base, episodes: 10, estimatedEpisodes: 4, failedMovies: 1, missingEpisodes: 2 };
    expect(hoursNotes(h)).toEqual({
      approx: "Estimated: 4 of 10 episodes use an average runtime. 1 movie could not be loaded and is not counted.",
      line:
        "Estimated: 4 of 10 episodes use an average runtime. 1 movie could not be loaded and is not counted. " +
        "2 episodes had no runtime and are not counted.",
    });
    expect(hoursNotes({ ...base, missingMovies: 1 })).toEqual({
      approx: null,
      line: "1 movie had no runtime and is not counted.",
    });
    expect(hoursNotes(base)).toEqual({ approx: null, line: null });
  });
});

describe("splitHours", () => {
  it("rounds hours down and adds days only above 48 hours", () => {
    expect(splitHours(119)).toEqual({ hours: 1, days: null });
    expect(splitHours(48 * 60)).toEqual({ hours: 48, days: null });
    expect(splitHours(49 * 60)).toEqual({ hours: 49, days: 2 });
    expect(splitHours(312 * 60 + 59)).toEqual({ hours: 312, days: 13 });
  });
});

describe("topSeries", () => {
  it("ranks shows by episodes watched, ties by title, skipping shows without details", () => {
    const shows = new Map([
      [1, { title: "Beta" }],
      [2, { title: "Alpha" }],
      [3, { title: "Gamma" }],
    ]);
    const episodes = [ep(3, 1, 1), ep(3, 1, 2), ep(3, 1, 3), ep(1, 1, 1), ep(2, 1, 1), ep(4, 1, 1), ep(4, 1, 2)];
    expect(topSeries(episodes, shows)).toEqual([
      { show: { title: "Gamma" }, episodes: 3 },
      { show: { title: "Alpha" }, episodes: 1 },
      { show: { title: "Beta" }, episodes: 1 },
    ]);
  });

  it("keeps at most five", () => {
    const shows = new Map(Array.from({ length: 7 }, (_, i) => [i, { title: `S${i}` }]));
    expect(topSeries(Array.from({ length: 7 }, (_, i) => ep(i, 1, 1)), shows)).toHaveLength(5);
  });
});

describe("genreTitles", () => {
  it("lists each fetched movie's and show's genres once, skipping failed lookups", () => {
    const r = rows({ watched: [movie(1), movie(2), show(10)], episodes: [ep(10, 1, 1), ep(11, 1, 1)] });
    const f = fetched({
      movies: new Map([[1, { runtime: 90, genres: ["Drama"] }]]),
      shows: new Map([
        [10, { episodeRunTime: 30, genres: ["Comedy", "Drama"] }],
        [12, { episodeRunTime: 30, genres: ["Western"] }],
      ]),
    });
    // Show 10 is both finished and started: one entry. Movie 2 and show 11 failed: none.
    expect(genreTitles(planFetches(r), f)).toEqual([["Drama"], ["Comedy", "Drama"]]);
  });
});

describe("nextHistoryHref", () => {
  it("omits all time, which is the default", () => {
    expect(nextHistoryHref("all")).toBe("/history");
    expect(nextHistoryHref("2024")).toBe("/history?year=2024");
  });
});

describe("nextStatsHref", () => {
  it("omits the current year, which is the default", () => {
    expect(nextStatsHref("2026", 2026)).toBe("/stats");
    expect(nextStatsHref("2024", 2026)).toBe("/stats?year=2024");
    expect(nextStatsHref("all", 2026)).toBe("/stats?year=all");
  });
});
