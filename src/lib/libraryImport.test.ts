import { describe, expect, it } from "vitest";
import {
  analyzeImportFile,
  fileDay,
  importBatches,
  importedAt,
  IMPORT_BATCH,
  letterboxdRating,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  normalizeTitle,
  pickFindResult,
  pickMovieMatch,
  planImport,
  readImportFile,
  type FileRow,
  type ImportTarget,
  type MatchedRow,
} from "./libraryImport";
import type { ImportCandidate, WatchStateValue } from "@/lib/types";

const TODAY = "2026-12-05";

const IMDB_RATINGS_NEW =
  "Const,Your Rating,Date Rated,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors";
const IMDB_RATINGS_OLD =
  "Const,Your Rating,Date Rated,Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors";
const IMDB_LIST =
  "Position,Const,Created,Modified,Description,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors,Your Rating,Date Rated";
const LB_RATINGS = "Date,Name,Year,Letterboxd URI,Rating";
const LB_LIST = "Date,Name,Year,Letterboxd URI";

const imdbRating = (id: string, rating: string, type = "Movie", date = "2019-05-01", title = "Heat") =>
  `${id},${rating},${date},${title},${title},https://www.imdb.com/title/${id}/,${type},8.3,170,1995,"Crime, Drama",700000,1995-12-15,Michael Mann`;
const imdbListRow = (pos: number, id: string, type = "Movie", created = "2020-02-02") =>
  `${pos},${id},${created},${created},,Heat,Heat,https://www.imdb.com/title/${id}/,${type},8.3,170,1995,Crime,700000,1995-12-15,Michael Mann,9,2020-01-01`;

const analyze = (name: string, ...lines: string[]) => analyzeImportFile(name, lines.join("\r\n"), TODAY);
const ok = (file: ReturnType<typeof analyzeImportFile>) => {
  if (!file.ok) throw new Error(`expected a readable file, got: ${JSON.stringify(file.error)}`);
  return file;
};

describe("analyzeImportFile: detection", () => {
  it("reads an IMDb ratings export in the current format", () => {
    const file = ok(analyze("ratings.csv", IMDB_RATINGS_NEW, imdbRating("tt0113277", "8")));
    expect(file).toMatchObject({ source: "imdb", label: "IMDb ratings", target: "ratings", fixed: true });
    expect(file.rows).toEqual([
      { row: 2, title: "Heat", year: "1995", imdbId: "tt0113277", send: { row: 2, imdbId: "tt0113277", rating: 8, date: "2019-05-01" } },
    ]);
  });

  it("reads an IMDb ratings export in the old format, header matched case- and space-insensitively", () => {
    const header = IMDB_RATINGS_OLD.replace("Your Rating", " your rating ").replace("Const", "CONST");
    const file = ok(analyze("x.csv", header, "tt0113277,7,2019-05-01,Heat,https://x,movie,8.3,170,1995,Crime,1,1995-12-15,M"));
    expect(file.rows[0].send).toEqual({ row: 2, imdbId: "tt0113277", rating: 7, date: "2019-05-01" });
  });

  it.each([
    ["WATCHLIST.csv", "watchlist", "IMDb watchlist"],
    ["my-watched-films.csv", "watched", "IMDb watched"],
    ["Favorites 2019.csv", undefined, "IMDb list"],
  ])("reads an IMDb list named %s with the Import-as default from its name", (name, target, label) => {
    const file = ok(analyze(name, IMDB_LIST, imdbListRow(1, "tt0113277")));
    expect(file).toMatchObject({ source: "imdb", label, fixed: false });
    expect(file.target).toBe(target);
    // A list's own "Your Rating" column is ignored; its date is "Created".
    expect(file.rows[0].send).toEqual({ row: 2, imdbId: "tt0113277", date: "2020-02-02" });
  });

  it("reads Letterboxd ratings.csv", () => {
    const file = ok(analyze("ratings.csv", LB_RATINGS, '2021-03-04,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/1,4.5'));
    expect(file).toMatchObject({ source: "letterboxd", label: "Letterboxd ratings", target: "ratings", fixed: true });
    expect(file.rows[0]).toEqual({
      row: 2,
      title: "Crouching Tiger, Hidden Dragon",
      year: "2000",
      imdbId: "",
      send: { row: 2, name: "Crouching Tiger, Hidden Dragon", year: 2000, rating: 9, date: "2021-03-04" },
    });
  });

  it.each([
    ["watched.csv", "watched", "Letterboxd watched"],
    ["watchlist.csv", "watchlist", "Letterboxd watchlist"],
    ["films.csv", undefined, "Letterboxd list"],
  ])("reads Letterboxd %s with its Import-as default", (name, target, label) => {
    const file = ok(analyze(name, LB_LIST, "2021-03-04,Spirited Away,2001,https://boxd.it/2"));
    expect(file).toMatchObject({ source: "letterboxd", label, fixed: false });
    expect(file.target).toBe(target);
    expect(file.rows[0].send).toEqual({ row: 2, name: "Spirited Away", year: 2001, date: "2021-03-04" });
  });

  it.each([
    ["diary.csv", "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date"],
    ["reviews.csv", "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date"],
  ])("refuses Letterboxd %s", (name, header) => {
    expect(analyze(name, header, "2021-03-04,Heat,1995,https://boxd.it/3,4,,,2021-03-04")).toEqual({
      ok: false,
      name,
      error: { code: "letterboxdOther" },
    });
  });

  it("refuses the Letterboxd ZIP by its first bytes", () => {
    expect(analyzeImportFile("letterboxd-export.zip", "PK\u0003\u0004\u0014\u0000binary", TODAY)).toEqual({
      ok: false,
      name: "letterboxd-export.zip",
      error: { code: "zip" },
    });
  });

  it.each([
    ["an unknown CSV", "Title,Score\nHeat,5"],
    ["a semicolon-separated re-save", IMDB_RATINGS_NEW.replaceAll(",", ";") + "\ntt0113277;8;2019-05-01;Heat"],
    ["a tab-separated re-save", LB_RATINGS.replaceAll(",", "\t") + "\n2021-03-04\tHeat\t1995\tx\t4"],
  ])("refuses %s with the original-file hint", (_what, text) => {
    expect(analyzeImportFile("export.csv", text, TODAY)).toMatchObject({
      ok: false,
      error: { code: "unknown" },
    });
  });

  it("refuses a header with no rows", () => {
    expect(analyze("ratings.csv", LB_RATINGS, "")).toMatchObject({ ok: false, error: { code: "empty" } });
  });

  it("refuses a damaged file with the row number", () => {
    expect(analyze("ratings.csv", LB_RATINGS, '2021-03-04,"Heat,1995,x,4')).toMatchObject({
      ok: false,
      error: { code: "damaged", values: { row: 2 } },
    });
  });

  it("accepts exactly MAX_IMPORT_ROWS rows and refuses one more, whole, with its count", () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => `2021-03-04,Film ${i},2000,x`);
    expect(analyze("watched.csv", LB_LIST, ...rows(MAX_IMPORT_ROWS)).ok).toBe(true);
    expect(analyze("watched.csv", LB_LIST, ...rows(MAX_IMPORT_ROWS + 1))).toMatchObject({
      ok: false,
      error: { code: "tooManyRows", values: { rows: MAX_IMPORT_ROWS + 1 } },
    });
  });

  it("refuses a huge file by the row limit without parsing all of it", () => {
    expect(analyze("watched.csv", LB_LIST, ..."x\n".repeat(MAX_IMPORT_ROWS + 50).split("\n"), '"unterminated')).toMatchObject({
      ok: false,
      error: { code: "tooManyRows" },
    });
  });

  it("refuses a record with too many cells as damaged", () => {
    expect(analyze("watched.csv", LB_LIST, ",".repeat(1000))).toMatchObject({
      ok: false,
      error: { code: "damaged", values: { row: 2 } },
    });
  });

  it("warns when the file was not UTF-8 (replacement characters), and still reads it", () => {
    const file = ok(analyze("watched.csv", LB_LIST, "2021-03-04,Am�lie,2001,x"));
    expect(file.warning).toEqual({ code: "encoding" });
    expect(ok(analyze("watched.csv", LB_LIST, "2021-03-04,Amélie,2001,x")).warning).toBeUndefined();
  });
});

describe("readImportFile", () => {
  it("refuses a file over the size cap before reading it", async () => {
    const big = new File(["x"], "ratings.csv");
    Object.defineProperty(big, "size", { value: MAX_IMPORT_FILE_BYTES + 1 });
    big.text = () => Promise.reject(new Error("must not read"));
    await expect(readImportFile(big, TODAY)).resolves.toEqual({
      ok: false,
      name: "ratings.csv",
      error: { code: "tooBig" },
    });
  });

  it("reads and analyzes a file within the cap", async () => {
    const file = new File([`${LB_LIST}\n2021-03-04,Up,2009,x\n`], "watchlist.csv");
    await expect(readImportFile(file, TODAY)).resolves.toMatchObject({ ok: true, target: "watchlist" });
  });
});

describe("row mapping", () => {
  const imdbRows = (...lines: string[]) => ok(analyze("ratings.csv", IMDB_RATINGS_NEW, ...lines)).rows;
  const lbRatings = (...ratings: string[]) =>
    ok(analyze("ratings.csv", LB_RATINGS, ...ratings.map((r, i) => `2021-03-04,Film ${i},2000,x,${r}`))).rows;

  it("skips a malformed Const as unreadable, and never sends it", () => {
    const [bad, empty] = imdbRows(imdbRating("nm0000123", "8"), imdbRating("", "8"));
    expect(bad).toMatchObject({ imdbId: "nm0000123", skip: "unreadable" });
    expect(bad.send).toBeUndefined();
    expect(empty.skip).toBe("unreadable");
  });

  it.each([
    ["TV Episode", { skip: "episode" }],
    ["tvEpisode", { skip: "episode" }],
    ["Video Game", { skip: "notTitle" }],
    ["videoGame", { skip: "notTitle" }],
    ["Podcast Series", { skip: "notTitle" }],
    ["Podcast Episode", { skip: "notTitle" }],
    ["Music Video", { skip: "notTitle" }],
    ["TV Series", { tv: true }],
    ["tvSeries", { tv: true }],
    ["TV Mini Series", { tv: true }],
    ["tvMiniSeries", { tv: true }],
    ["Movie", {}],
    ["TV Movie", {}],
    ["Short", {}],
    ["", {}],
  ])("maps Title Type %j", (type, expected) => {
    const [row] = imdbRows(imdbRating("tt0306414", "9", type));
    if ("skip" in expected) {
      expect(row.skip).toBe(expected.skip);
      expect(row.send).toBeUndefined();
    } else {
      expect(row.skip).toBeUndefined();
      expect(row.send).toEqual({ row: 2, imdbId: "tt0306414", rating: 9, date: "2019-05-01", ...expected });
    }
  });

  it("skips an IMDb rating outside 1-10 as unreadable", () => {
    expect(imdbRows(imdbRating("tt1", "0"), imdbRating("tt2", "11"), imdbRating("tt3", "7.5"), imdbRating("tt4", "")).map((r) => r.skip))
      .toEqual(["unreadable", "unreadable", "unreadable", "unreadable"]);
    expect(imdbRows(imdbRating("tt5", "1"), imdbRating("tt6", "10")).map((r) => r.send && "rating" in r.send && r.send.rating)).toEqual([1, 10]);
  });

  it("doubles Letterboxd half-star ratings exactly, 0.5 -> 1 to 5 -> 10", () => {
    const sent = lbRatings("0.5", "1", "1.5", "2", "2.5", "3", "3.5", "4", "4.5", "5", "5.0").map((r) => r.send?.rating);
    expect(sent).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10]);
  });

  it.each(["0", "5.5", "3.3", "3,5", "", "four", "-1", "10"])("skips the Letterboxd rating %j as unreadable", (raw) => {
    expect(letterboxdRating(raw)).toBeUndefined();
    const [row] = ok(analyze("ratings.csv", LB_RATINGS, `2021-03-04,Film,2000,x,"${raw}"`)).rows;
    expect(row.skip).toBe("unreadable");
  });

  it("reads a Letterboxd row with no year, and refuses a malformed year or a missing or over-long name", () => {
    const rows = ok(
      analyze("watched.csv", LB_LIST, "2021-03-04,Untitled Project,,x", "2021-03-04,Heat,95,x", "2021-03-04,,2000,x", `2021-03-04,${"n".repeat(301)},2000,x`, `2021-03-04,${"n".repeat(300)},2000,x`),
    ).rows;
    expect(rows[0].send).toEqual({ row: 2, name: "Untitled Project", date: "2021-03-04" });
    expect(rows.slice(1, 4).map((r) => r.skip)).toEqual(["unreadable", "unreadable", "unreadable"]);
    expect(rows[4].send).toMatchObject({ name: "n".repeat(300) });
  });

  it("trims names and ids", () => {
    const [row] = ok(analyze("watched.csv", LB_LIST, "2021-03-04,  Heat  ,1995,x")).rows;
    expect(row.send).toMatchObject({ name: "Heat", year: 1995 });
    const [imdb] = imdbRows(imdbRating(" tt0113277 ", "8"));
    expect(imdb.send).toMatchObject({ imdbId: "tt0113277" });
  });
});

describe("dates", () => {
  it.each([
    ["2019-05-01", "2019-05-01"],
    ["1990-01-01", "1990-01-01"],
    [TODAY, TODAY],
    ["5/1/2019", undefined],
    ["01/05/2019", undefined],
    ["1989-12-31", undefined],
    ["2026-12-06", undefined],
    ["2019-02-30", undefined],
    ["2019-13-01", undefined],
    ["", undefined],
  ])("keeps a file date %j as %j", (raw, day) => {
    expect(fileDay(raw, TODAY)).toBe(day);
  });

  it("leaves the date off a row whose date is unusable, so the server uses the import time", () => {
    const [row] = ok(analyze("watched.csv", LB_LIST, "5/1/2019,Heat,1995,x")).rows;
    expect(row.send).toEqual({ row: 2, name: "Heat", year: 1995 });
  });

  it("stores a file date at 12:00 UTC, and anything unusable or still ahead of now as now", () => {
    const now = new Date("2026-12-05T18:30:00.000Z");
    expect(importedAt("2019-05-01", now).toISOString()).toBe("2019-05-01T12:00:00.000Z");
    expect(importedAt(undefined, now)).toBe(now);
    expect(importedAt("1989-12-31", now)).toBe(now);
    expect(importedAt("2026-12-06", now)).toBe(now);
    expect(importedAt("2019-02-30", now)).toBe(now);
    const morning = new Date("2026-12-05T08:00:00.000Z");
    expect(importedAt("2026-12-05", morning)).toBe(morning);
  });
});

describe("importBatches", () => {
  const ratingsFile = (...rows: FileRow[]) => ({ source: "letterboxd" as const, target: "ratings" as ImportTarget, rows });
  const listFile = (target: ImportTarget, ...rows: FileRow[]) => ({ source: "letterboxd" as const, target, rows });
  const lb = (row: number, name: string, year?: number, rating?: number): FileRow => ({
    row,
    title: name,
    year: year ? String(year) : "",
    imdbId: "",
    send: { row, name, ...(year && { year }), ...(rating && { rating }) },
  });

  it("sends ratings files first, then watched, then watchlist, in batches of IMPORT_BATCH", () => {
    const many = Array.from({ length: IMPORT_BATCH + 1 }, (_, i) => lb(i + 2, `Film ${i}`, 2000));
    const { batches } = importBatches([listFile("watchlist", lb(2, "A")), listFile("watched", ...many), ratingsFile(lb(2, "B", 2001, 8))]);
    expect(batches.map((b) => [b.file, b.target, b.rows.length])).toEqual([
      [2, "ratings", 1],
      [1, "watched", IMPORT_BATCH],
      [1, "watched", 1],
      [0, "watchlist", 1],
    ]);
  });

  it("never sends a skipped row", () => {
    const skipped: FileRow = { row: 3, title: "Ep", year: "", imdbId: "tt1", skip: "episode" };
    const { batches } = importBatches([listFile("watched", lb(2, "A"), skipped)]);
    expect(batches[0].rows).toEqual([{ row: 2, name: "A" }]);
  });

  it("drops a watched row that a ratings file in the same import also has (the rating marks it watched)", () => {
    const imdbWatched = { source: "imdb" as const, target: "watched" as ImportTarget, rows: [
      { row: 2, title: "Heat", year: "1995", imdbId: "tt0113277", send: { row: 2, imdbId: "tt0113277" } },
      { row: 3, title: "Up", year: "2009", imdbId: "tt1049413", send: { row: 3, imdbId: "tt1049413" } },
    ] };
    const imdbRatings = { source: "imdb" as const, target: "ratings" as ImportTarget, rows: [
      { row: 2, title: "Heat", year: "1995", imdbId: "tt0113277", send: { row: 2, imdbId: "tt0113277", rating: 8 } },
    ] };
    const { batches, covered } = importBatches([
      imdbWatched,
      imdbRatings,
      listFile("watched", lb(2, "Café", 2001), lb(3, "Heat", 1995)),
      ratingsFile(lb(2, "cafe", 2001, 9)),
      listFile("watchlist", lb(2, "Café", 2001)),
    ]);
    // Each covered row points at the ratings row whose outcome it shares in the report.
    expect(covered).toEqual(new Map([["0:2", "1:2"], ["2:2", "3:2"]]));
    const sent = (file: number) => batches.filter((b) => b.file === file).flatMap((b) => b.rows.map((r) => r.row));
    expect(sent(0)).toEqual([3]);
    expect(sent(2)).toEqual([3]);
    // Watchlist rows are never dropped: watched beats watchlist on the server anyway.
    expect(sent(4)).toEqual([2]);
  });
});

describe("normalizeTitle", () => {
  it.each([
    ["Amélie", "amelie"],
    ["Crouching Tiger, Hidden Dragon", "crouching tiger hidden dragon"],
    ["Fast & Furious", "fast and furious"],
    ["Fast&Furious", "fast and furious"],
    ["  WALL·E  ", "wall e"],
    ["Mission: Impossible – Dead Reckoning", "mission impossible dead reckoning"],
    ["The Thing", "the thing"],
    ["千と千尋の神隠し", "千と千尋の神隠し"],
    ["Ｆｕｌｌ ｗｉｄｔｈ", "full width"],
  ])("normalizes %j to %j", (raw, normal) => {
    expect(normalizeTitle(raw)).toBe(normal);
  });

  it("keeps leading articles, so The Thing is not Thing", () => {
    expect(normalizeTitle("The Thing")).not.toBe(normalizeTitle("Thing"));
  });
});

const candidate = (over: Partial<ImportCandidate>): ImportCandidate => ({
  mediaType: "movie",
  tmdbId: 1,
  title: "Heat",
  originalTitle: "Heat",
  posterPath: "/heat.jpg",
  year: 1995,
  voteCount: 100,
  ...over,
});

describe("pickFindResult", () => {
  const movie = candidate({ tmdbId: 949 });
  const show = candidate({ mediaType: "tv", tmdbId: 1438, title: "The Wire", originalTitle: "The Wire" });

  it("takes the movie when only movies match", () => {
    expect(pickFindResult({ movies: [movie], tv: [], episode: false })).toEqual({ status: "matched", candidate: movie });
  });

  it("takes the series when only series match", () => {
    expect(pickFindResult({ movies: [], tv: [show], episode: false })).toEqual({ status: "matched", candidate: show });
  });

  it("lets the TV hint decide when both match, else takes the movie", () => {
    const both = { movies: [movie], tv: [show], episode: false };
    expect(pickFindResult(both, true)).toEqual({ status: "matched", candidate: show });
    expect(pickFindResult(both)).toEqual({ status: "matched", candidate: movie });
    expect(pickFindResult(both, false)).toEqual({ status: "matched", candidate: movie });
  });

  it("takes the most-voted of several duplicates", () => {
    const dupe = candidate({ tmdbId: 2, voteCount: 5000 });
    expect(pickFindResult({ movies: [movie, dupe], tv: [], episode: false })).toEqual({ status: "matched", candidate: dupe });
  });

  it("reports an episode-only result as a TV episode", () => {
    expect(pickFindResult({ movies: [], tv: [], episode: true })).toEqual({ status: "episode" });
  });

  it("reports nothing as not found, and a result with no title at all as not found", () => {
    expect(pickFindResult({ movies: [], tv: [], episode: false })).toEqual({ status: "notFound" });
    expect(pickFindResult({ movies: [candidate({ title: "", originalTitle: "" })], tv: [], episode: false })).toEqual({
      status: "notFound",
    });
  });
});

describe("pickMovieMatch", () => {
  it("matches the one exact title", () => {
    const heat = candidate({});
    expect(pickMovieMatch("heat", [heat, candidate({ tmdbId: 2, title: "Heat Wave", originalTitle: "Heat Wave" })], 1995)).toEqual({
      status: "matched",
      candidate: heat,
    });
  });

  it("matches on the original title", () => {
    const parasite = candidate({ tmdbId: 496243, title: "Parasite", originalTitle: "기생충", year: 2019 });
    expect(pickMovieMatch("기생충", [parasite], 2019)).toEqual({ status: "matched", candidate: parasite });
  });

  it("picks a remake by its year", () => {
    const dune84 = candidate({ tmdbId: 841, title: "Dune", originalTitle: "Dune", year: 1984, voteCount: 3656 });
    const dune21 = candidate({ tmdbId: 438631, title: "Dune", originalTitle: "Dune", year: 2021, voteCount: 16120 });
    expect(pickMovieMatch("Dune", [dune21, dune84], 1984)).toEqual({ status: "matched", candidate: dune84 });
    expect(pickMovieMatch("Dune", [dune84, dune21], 2021)).toEqual({ status: "matched", candidate: dune21 });
  });

  it("takes a same-year namesake only when it has at least 10x the runner-up's votes (0 counts as 1)", () => {
    const famous = candidate({ tmdbId: 1, voteCount: 1000 });
    expect(pickMovieMatch("Heat", [candidate({ tmdbId: 2, voteCount: 100 }), famous], 1995)).toEqual({ status: "matched", candidate: famous });
    expect(pickMovieMatch("Heat", [candidate({ tmdbId: 2, voteCount: 101 }), famous], 1995)).toEqual({ status: "ambiguous" });
    expect(pickMovieMatch("Heat", [candidate({ voteCount: 9 }), candidate({ tmdbId: 2, voteCount: 0 })], 1995)).toEqual({ status: "ambiguous" });
    const ten = candidate({ voteCount: 10 });
    expect(pickMovieMatch("Heat", [ten, candidate({ tmdbId: 2, voteCount: 0 })], 1995)).toEqual({ status: "matched", candidate: ten });
  });

  it("allows a candidate's year to be the file's plus or minus 1 (festival year vs release year), no further", () => {
    const crash = candidate({ tmdbId: 1640, title: "Crash", originalTitle: "Crash", year: 2005, voteCount: 4125 });
    expect(pickMovieMatch("Crash", [crash], 2004)).toEqual({ status: "matched", candidate: crash });
    expect(pickMovieMatch("Crash", [crash], 2006)).toEqual({ status: "matched", candidate: crash });
    expect(pickMovieMatch("Crash", [crash], 2003)).toEqual({ status: "none" });
    expect(pickMovieMatch("Crash", [candidate({ title: "Crash", originalTitle: "Crash", year: null })], 2004)).toEqual({ status: "none" });
  });

  it("with no year, needs a unique (or dominant) exact title", () => {
    const solo = candidate({ title: "Untitled Project", originalTitle: "Untitled Project", year: null });
    expect(pickMovieMatch("Untitled Project", [solo])).toEqual({ status: "matched", candidate: solo });
    expect(pickMovieMatch("Heat", [candidate({ year: 1995, voteCount: 900 }), candidate({ tmdbId: 2, year: 1986, voteCount: 100 })])).toEqual({
      status: "ambiguous",
    });
  });

  it("never accepts a near miss, even as the only result", () => {
    expect(pickMovieMatch("The Thing", [candidate({ title: "Thing", originalTitle: "Thing", year: 1982 })], 1982)).toEqual({ status: "none" });
    expect(pickMovieMatch("Heat", [candidate({ title: "Heat 2", originalTitle: "Heat 2" })], 1995)).toEqual({ status: "none" });
  });

  it("never matches a candidate with no title", () => {
    expect(pickMovieMatch("!", [candidate({ title: "", originalTitle: "" })])).toEqual({ status: "none" });
  });
});

const NOW = new Date("2026-12-05T18:00:00.000Z");
const at = (day: string) => new Date(`${day}T12:00:00.000Z`);
const matched = (row: number, tmdbId: number, extra: Partial<MatchedRow> = {}): MatchedRow => ({
  row,
  mediaType: "movie",
  tmdbId,
  title: `Film ${tmdbId}`,
  posterPath: null,
  at: at("2019-05-01"),
  ...extra,
});

describe("planImport: the merge table", () => {
  const none = () => new Map<string, number>();
  const statuses = (entries: [string, WatchStateValue][] = []) => new Map(entries);

  it("rating r, nothing here: adds the rating (dated from the file) and marks the title watched", () => {
    const plan = planImport("ratings", [matched(2, 949, { rating: 8 })], none(), statuses());
    expect(plan.results).toEqual([{ row: 2, status: "added" }]);
    expect(plan.ratings).toEqual([{ mediaType: "movie", tmdbId: 949, title: "Film 949", posterPath: null, value: 8, updatedAt: at("2019-05-01") }]);
    expect(plan.watched).toEqual([{ mediaType: "movie", tmdbId: 949, title: "Film 949", posterPath: null, updatedAt: at("2019-05-01") }]);
    expect(plan.upgrades).toEqual([]);
  });

  it("rating r, rating r here: nothing to rate, already", () => {
    const plan = planImport("ratings", [matched(2, 949, { rating: 8 })], new Map([["movie:949", 8]]), statuses([["movie:949", "watched"]]));
    expect(plan.results).toEqual([{ row: 2, status: "already" }]);
    expect(plan.ratings).toEqual([]);
    expect(plan.watched).toEqual([]);
  });

  it("rating r, rating y here: keeps yours, reports it, and still marks the title watched", () => {
    const plan = planImport("ratings", [matched(2, 949, { rating: 8 })], new Map([["movie:949", 6]]), statuses([["movie:949", "watchlist"]]));
    expect(plan.results).toEqual([{ row: 2, status: "kept", yours: 6 }]);
    expect(plan.ratings).toEqual([]);
    expect(plan.upgrades).toEqual([{ mediaType: "movie", tmdbId: 949 }]);
    expect(plan.watched).toHaveLength(1);
  });

  it("watched, nothing here: adds Watched", () => {
    const plan = planImport("watched", [matched(2, 949)], none(), statuses());
    expect(plan.results).toEqual([{ row: 2, status: "added" }]);
    expect(plan.watched).toHaveLength(1);
    expect(plan.ratings).toEqual([]);
  });

  it("watched, Watchlist here: moves it to Watched, dated from the file", () => {
    const plan = planImport("watched", [matched(2, 949)], none(), statuses([["movie:949", "watchlist"]]));
    expect(plan.results).toEqual([{ row: 2, status: "added" }]);
    expect(plan.upgrades).toEqual([{ mediaType: "movie", tmdbId: 949 }]);
    expect(plan.watched).toEqual([{ mediaType: "movie", tmdbId: 949, title: "Film 949", posterPath: null, updatedAt: at("2019-05-01") }]);
  });

  it("watched, Watched here: already", () => {
    const plan = planImport("watched", [matched(2, 949)], none(), statuses([["movie:949", "watched"]]));
    expect(plan.results).toEqual([{ row: 2, status: "already" }]);
    expect(plan.watched).toEqual([]);
  });

  it("watchlist, nothing here: adds Watchlist", () => {
    const plan = planImport("watchlist", [matched(2, 949)], none(), statuses());
    expect(plan.results).toEqual([{ row: 2, status: "added" }]);
    expect(plan.watchlist).toHaveLength(1);
    expect(plan.watched).toEqual([]);
  });

  it.each(["watchlist", "watched"] as const)("watchlist, %s here: already (watched beats watchlist)", (here) => {
    const plan = planImport("watchlist", [matched(2, 949)], none(), statuses([["movie:949", here]]));
    expect(plan.results).toEqual([{ row: 2, status: "already" }]);
    expect(plan.watchlist).toEqual([]);
    expect(plan.upgrades).toEqual([]);
  });

  it("a later row of the same batch mapped to the same title is already, whatever it says", () => {
    const plan = planImport("ratings", [matched(2, 949, { rating: 8 }), matched(3, 949, { rating: 3 }), matched(4, 949, { mediaType: "tv", rating: 5 })], none(), statuses());
    expect(plan.results).toEqual([
      { row: 2, status: "added" },
      { row: 3, status: "already" },
      { row: 4, status: "added" },
    ]);
    expect(plan.ratings.map((r) => [r.mediaType, r.value])).toEqual([["movie", 8], ["tv", 5]]);
  });
});

describe("planImport: order and repetition", () => {
  type Library = { ratings: Map<string, number>; statuses: Map<string, WatchStateValue> };
  // Applies a plan the way the action's transaction does: create-only ratings, delete-then-create upgrades.
  const apply = (lib: Library, plan: ReturnType<typeof planImport>) => {
    for (const r of plan.ratings) if (!lib.ratings.has(`${r.mediaType}:${r.tmdbId}`)) lib.ratings.set(`${r.mediaType}:${r.tmdbId}`, r.value);
    for (const u of plan.upgrades) if (lib.statuses.get(`${u.mediaType}:${u.tmdbId}`) === "watchlist") lib.statuses.delete(`${u.mediaType}:${u.tmdbId}`);
    for (const w of plan.watched) if (!lib.statuses.has(`${w.mediaType}:${w.tmdbId}`)) lib.statuses.set(`${w.mediaType}:${w.tmdbId}`, "watched");
    for (const w of plan.watchlist) if (!lib.statuses.has(`${w.mediaType}:${w.tmdbId}`)) lib.statuses.set(`${w.mediaType}:${w.tmdbId}`, "watchlist");
  };
  const run = (lib: Library, target: ImportTarget, rows: MatchedRow[]) => {
    const plan = planImport(target, rows, new Map(lib.ratings), new Map(lib.statuses));
    apply(lib, plan);
    return plan.results;
  };
  const files: [ImportTarget, MatchedRow[]][] = [
    ["ratings", [matched(2, 1, { rating: 8 }), matched(3, 2, { rating: 6 })]],
    ["watched", [matched(2, 2), matched(3, 3), matched(4, 4)]],
    ["watchlist", [matched(2, 3), matched(3, 4), matched(4, 5), matched(5, 1)]],
  ];
  const permutations = <T,>(list: T[]): T[][] =>
    list.length <= 1 ? [list] : list.flatMap((item, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [item, ...rest]));
  const fresh = (): Library => ({
    ratings: new Map(),
    // Something the user already had: a rating import must not touch the watchlisted title 9.
    statuses: new Map([["movie:9", "watchlist"]]),
  });

  it("ends in the same library whichever file goes first", () => {
    const finals = permutations(files).map((order) => {
      const lib = fresh();
      for (const [target, rows] of order) run(lib, target, rows);
      return JSON.stringify({ ratings: Array.from(lib.ratings).sort(), statuses: Array.from(lib.statuses).sort() });
    });
    expect(new Set(finals).size).toBe(1);
    expect(JSON.parse(finals[0])).toEqual({
      ratings: [["movie:1", 8], ["movie:2", 6]],
      statuses: [["movie:1", "watched"], ["movie:2", "watched"], ["movie:3", "watched"], ["movie:4", "watched"], ["movie:5", "watchlist"], ["movie:9", "watchlist"]],
    });
  });

  it("changes nothing on a second run: every row is already", () => {
    const lib = fresh();
    for (const [target, rows] of files) run(lib, target, rows);
    for (const [target, rows] of files) expect(run(lib, target, rows).every((r) => r.status === "already")).toBe(true);
  });
});

describe("Trakt JSON files", () => {
  const ids = (imdb: string | null, tmdb: number | null) => ({ trakt: 1, slug: "x", ...(imdb && { imdb }), ...(tmdb && { tmdb }) });
  const movie = (title: string, year: number | null, imdb: string | null, tmdb: number | null) => ({ title, year, ids: ids(imdb, tmdb) });
  const heat = movie("Heat", 1995, "tt0113277", 949);
  const wire = movie("The Wire", 2002, "tt0306414", 1438);
  const trakt = (name: string, entries: unknown) => analyzeImportFile(name, JSON.stringify(entries), TODAY);

  it("reads a ratings file by its entries, whatever it is called: ratings, fixed, dated by rated_at", () => {
    const file = ok(
      trakt("export-3.json", [
        { rated_at: "2019-05-01T23:30:00.000Z", rating: 8, type: "movie", movie: heat },
        { rated_at: "2020-06-07T01:02:03.000Z", rating: 10, type: "show", show: wire },
      ]),
    );
    expect(file).toMatchObject({ source: "trakt", label: "Trakt ratings", target: "ratings", fixed: true });
    expect(file.rows).toEqual([
      { row: 2, title: "Heat", year: "1995", imdbId: "tt0113277", send: { row: 2, imdbId: "tt0113277", rating: 8, date: "2019-05-01" } },
      { row: 3, title: "The Wire", year: "2002", imdbId: "tt0306414", send: { row: 3, imdbId: "tt0306414", tv: true, rating: 10, date: "2020-06-07" } },
    ]);
  });

  it.each([
    ["watched movies", [{ plays: 2, last_watched_at: "2021-03-04T10:00:00.000Z", movie: heat }], "watched", "2021-03-04"],
    ["a history file", [{ id: 5, watched_at: "2022-01-02T10:00:00.000Z", action: "scrobble", type: "movie", movie: heat }], "watched", "2022-01-02"],
    ["a watchlist", [{ rank: 1, id: 9, listed_at: "2023-05-06T10:00:00.000Z", type: "movie", movie: heat }], "watchlist", "2023-05-06"],
    ["entries with no known date key", [{ movie: heat }], undefined, undefined],
  ])("defaults Import as for %s from the entries' keys and leaves it open", (_what, entries, target, date) => {
    const file = ok(trakt("data.json", entries));
    expect(file.fixed).toBe(false);
    expect(file.target).toBe(target);
    expect(file.rows[0].send).toEqual({ row: 2, imdbId: "tt0113277", ...(date && { date }) });
  });

  it("marks a watched show as the series only: its seasons and episodes are not read", () => {
    const file = ok(
      trakt("watched-shows.json", [
        { plays: 56, last_watched_at: "2021-03-04T10:00:00.000Z", show: wire, seasons: [{ number: 1, episodes: [{ number: 1, plays: 1 }] }] },
      ]),
    );
    expect(file.rows).toEqual([
      { row: 2, title: "The Wire", year: "2002", imdbId: "tt0306414", send: { row: 2, imdbId: "tt0306414", tv: true, date: "2021-03-04" } },
    ]);
  });

  it("prefers the IMDb id, then the TMDB id with its media type, then a movie's name and year", () => {
    const file = ok(
      trakt("watchlist.json", [
        { listed_at: "2023-05-06T10:00:00.000Z", movie: movie("Heat", 1995, null, 949) },
        { listed_at: "2023-05-06T10:00:00.000Z", show: movie("The Wire", 2002, "not-an-id", 1438) },
        { listed_at: "2023-05-06T10:00:00.000Z", movie: movie("Obscure", 2001, null, null) },
        { listed_at: "2023-05-06T10:00:00.000Z", movie: movie("No Year", null, null, null) },
      ]),
    );
    expect(file.rows.map((r) => r.send)).toEqual([
      { row: 2, tmdbId: 949, mediaType: "movie", date: "2023-05-06" },
      { row: 3, tmdbId: 1438, mediaType: "tv", date: "2023-05-06" },
      { row: 4, name: "Obscure", year: 2001, date: "2023-05-06" },
      { row: 5, name: "No Year", date: "2023-05-06" },
    ]);
    expect(file.rows[1].imdbId).toBe("");
  });

  it("skips a show without ids, episodes, seasons and unreadable entries, each with its own reason", () => {
    const file = ok(
      trakt("ratings.json", [
        { rating: 9, show: movie("Lost Show", 1999, null, null) },
        { rating: 9, type: "episode", episode: { season: 1, number: 1, title: "Pilot", ids: { tmdb: 62118 } }, show: wire },
        { rating: 9, type: "season", season: { number: 1, ids: { tmdb: 3572 } }, show: wire },
        { rating: 11, movie: heat },
        { rating: "8", movie: heat },
        { rating: 7.5, movie: heat },
        { rating: 8 },
        "nonsense",
        { rating: 8, movie: movie("", 1995, null, null) },
        { rating: 8, movie: movie("Bad Id", 1995, null, -4) },
        { rating: 8, movie: heat, rated_at: "2999-01-01T00:00:00.000Z" },
      ]),
    );
    expect(file.rows.map((r) => r.skip)).toEqual([
      "noId", "episode", "notTitle", "unreadable", "unreadable", "unreadable", "unreadable", "unreadable", "unreadable", undefined, undefined,
    ]);
    // An episode's row names its show, but is never sent as the show.
    expect(file.rows[1]).toEqual({ row: 3, title: "The Wire", year: "2002", imdbId: "tt0306414", skip: "episode" });
    // A nonsense TMDB id is not sent as one: the movie falls back to its name.
    expect(file.rows[9].send).toEqual({ row: 11, name: "Bad Id", year: 1995, rating: 8 });
    // A date in the future is dropped, as in a CSV.
    expect(file.rows[10].send).toEqual({ row: 12, imdbId: "tt0113277", rating: 8 });
  });

  it.each([
    ["malformed JSON", '[{"movie": {"title": "Heat"', "damagedJson"],
    ["a truncated object", '{"movie": ', "damagedJson"],
    ["a JSON object, not a list", JSON.stringify({ movie: heat }), "unknown"],
    ["a list with no movie or show", JSON.stringify([{ title: "Heat" }, 5]), "unknown"],
    ["another site's JSON", JSON.stringify([{ name: "Heat", year: 1995 }]), "unknown"],
    ["an empty list", "[]", "empty"],
  ])("refuses %s", (_what, text, code) => {
    expect(analyzeImportFile("trakt.json", text, TODAY)).toEqual({ ok: false, name: "trakt.json", error: { code } });
  });

  it("accepts a BOM and leading whitespace, and refuses more than 10,000 entries with the count", () => {
    expect(ok(analyzeImportFile("w.json", `\uFEFF \n${JSON.stringify([{ listed_at: "2023-05-06T10:00:00.000Z", movie: heat }])}`, TODAY)).rows).toHaveLength(1);
    const many = Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => ({ movie: heat }));
    expect(trakt("big.json", many)).toMatchObject({ ok: false, error: { code: "tooManyEntries", values: { rows: MAX_IMPORT_ROWS + 1 } } });
    expect(ok(trakt("max.json", many.slice(1))).rows.at(-1)?.row).toBe(MAX_IMPORT_ROWS + 1);
  });

  it("a watched row is covered by a ratings row with the same TMDB id and media type, not by the other type", () => {
    const row = (n: number, mediaType: "movie" | "tv", rating?: number): FileRow => ({
      row: n, title: "", year: "", imdbId: "", send: { row: n, tmdbId: 949, mediaType, ...(rating && { rating }) },
    });
    const { batches, covered } = importBatches([
      { target: "ratings", rows: [row(2, "movie", 8)] },
      { target: "watched", rows: [row(2, "movie"), row(3, "tv")] },
    ]);
    expect(covered).toEqual(new Map([["1:2", "0:2"]]));
    expect(batches.map((b) => b.rows)).toEqual([[row(2, "movie", 8).send], [row(3, "tv").send]]);
  });
});
