import { describe, expect, it } from "vitest";
import bradPitt from "@/lib/tmdb/__fixtures__/person-287-combined-credits.json";
import vinceGilligan from "@/lib/tmdb/__fixtures__/person-66633-combined-credits.json";
import {
  buildFollowFeed,
  creditReason,
  monthLabel,
  reasonsLine,
  type FeedItem,
  type FollowPerson,
} from "@/lib/follows";
import { mapPersonCredits } from "@/lib/tmdb/people";
import type { RawCombinedCredits } from "@/lib/tmdb/types.raw";
import { CREW_GROUPS, type PersonCredit } from "@/lib/types";

const BRAD: FollowPerson = { personId: 287, name: "Brad Pitt", knownForDepartment: "Acting" };
const VINCE: FollowPerson = { personId: 66633, name: "Vince Gilligan", knownForDepartment: "Writing" };
const TODAY = "2026-12-05";

type Base = Omit<Extract<PersonCredit, { kind: "cast" }>, "kind" | "character">;
const base: Base = { mediaType: "movie", id: 1, title: "Title", posterPath: null, date: "2026-12-10", genreIds: [], adult: false };
const cast = (character: string, over: Partial<Base> = {}): PersonCredit => ({ kind: "cast", ...base, ...over, character });
const crew = (job: string, department: string, over: Partial<Base> = {}): PersonCredit => ({
  kind: "crew", ...base, ...over, job, department,
});
const label = (credit: PersonCredit, person: FollowPerson = BRAD) => creditReason(credit, person)?.label ?? null;

const feed = (entries: [FollowPerson, PersonCredit[]][], watched: string[] = [], today = TODAY) =>
  buildFollowFeed(entries.map(([person, credits]) => ({ person, credits })), new Set(watched), today);
const ids = (items: FeedItem[]) => items.map((i) => i.id);

describe("creditReason: what counts", () => {
  it("labels a role '<name> as <character>', and an empty character 'With <name>'", () => {
    expect(label(cast("Cliff Booth"))).toBe("Brad Pitt as Cliff Booth");
    expect(label(cast("  Cliff Booth "))).toBe("Brad Pitt as Cliff Booth");
    expect(label(cast(""))).toBe("With Brad Pitt");
    expect(label(cast("   "))).toBe("With Brad Pitt");
  });

  it.each([
    "Self", "self", "SELF", "Self - Guest", "Herself - Host", "Himself", "Themselves", "Themself",
    "Self - (archive footage)", "Self (archive footage)", "Tyler Durden (archive footage)",
    "Brad Pitt", "brad pitt", "Brad Pitt (uncredited)", "Brad Pitt (voice) (uncredited)",
  ])("drops the self appearance %j", (character) => {
    expect(label(cast(character))).toBeNull();
  });

  it("keeps characters that only look like a self role", () => {
    expect(label(cast("Selfridge"))).toBe("Brad Pitt as Selfridge");
    expect(label(cast("Narrator (voice)"))).toBe("Brad Pitt as Narrator (voice)");
    expect(label(cast("Brad Pitt's Stunt Double"))).toBe("Brad Pitt as Brad Pitt's Stunt Double");
  });

  it("drops adult credits, cast and crew", () => {
    expect(label(cast("Hero", { adult: true }))).toBeNull();
    expect(label(crew("Director", "Directing", { adult: true }))).toBeNull();
  });

  it("drops every credit on a TV talk, news or reality series, cast and crew", () => {
    for (const genre of [10767, 10763, 10764]) {
      expect(label(cast("Hero", { mediaType: "tv", genreIds: [35, genre] }))).toBeNull();
      expect(label(crew("Director", "Directing", { mediaType: "tv", genreIds: [genre] }))).toBeNull();
      expect(label(crew("Creator", "Creator", { mediaType: "tv", genreIds: [genre] }))).toBeNull();
    }
    expect(label(cast("Hero", { mediaType: "tv", genreIds: [18] }))).toBe("Brad Pitt as Hero");
  });

  it("drops documentary cast but keeps a documentary's director", () => {
    expect(label(cast("Narrator", { genreIds: [99] }))).toBeNull();
    expect(label(cast("Narrator", { mediaType: "tv", genreIds: [99] }))).toBeNull();
    expect(label(crew("Director", "Directing", { genreIds: [99] }))).toBe("Directed by Brad Pitt");
  });

  it("gives an actor the key jobs and none of their producer, thanks or other crew credits", () => {
    expect(label(crew("Director", "Directing"))).toBe("Directed by Brad Pitt");
    expect(label(crew("Creator", "Creator", { mediaType: "tv" }))).toBe("Created by Brad Pitt");
    for (const job of ["Writer", "Screenplay", "Story"]) expect(label(crew(job, "Writing"))).toBe("Written by Brad Pitt");
    for (const [job, department] of [["Producer", "Production"], ["Executive Producer", "Production"], ["Thanks", "Crew"], ["Vocals", "Sound"]]) {
      expect(label(crew(job, department))).toBeNull();
    }
  });

  it("ranks every KeyCrew job above cast", () => {
    for (const job of CREW_GROUPS.flatMap((g) => g.jobs)) {
      expect(creditReason(crew(job, "Any"), BRAD)?.rank).toBeLessThan(creditReason(cast("Hero"), BRAD)!.rank);
    }
  });

  it("counts any job in the person's own department", () => {
    const producer = { personId: 1, name: "Dede Gardner", knownForDepartment: "Production" };
    expect(label(crew("Producer", "Production"), producer)).toBe("Dede Gardner (Producer)");
    expect(label(crew("Executive Producer", "Production"), producer)).toBe("Dede Gardner (Executive Producer)");
    const composer = { personId: 2, name: "Hans Zimmer", knownForDepartment: "Sound" };
    expect(label(crew("Original Music Composer", "Sound"), composer)).toBe("Hans Zimmer (Original Music Composer)");
    const cinematographer = { personId: 3, name: "Roger Deakins", knownForDepartment: "Camera" };
    expect(label(crew("Director of Photography", "Camera"), cinematographer)).toBe("Roger Deakins (Director of Photography)");
    expect(label(crew("Producer", "Production"), cinematographer)).toBeNull();
  });

  it("gives someone with no known department the key jobs and cast credits only", () => {
    const unknown = { personId: 4, name: "Someone", knownForDepartment: null };
    expect(label(crew("Director", "Directing"), unknown)).toBe("Directed by Someone");
    expect(label(crew("Producer", "Production"), unknown)).toBeNull();
    expect(label(cast("Hero"), unknown)).toBe("Someone as Hero");
  });

  it("counts cast credits for everyone, a director's cameo included", () => {
    const director = { personId: 5, name: "Quentin Tarantino", knownForDepartment: "Directing" };
    expect(label(cast("Mr. Brown"), director)).toBe("Quentin Tarantino as Mr. Brown");
    expect(label(crew("Second Unit Director", "Directing"), director)).toBe("Quentin Tarantino (Second Unit Director)");
  });
});

describe("buildFollowFeed", () => {
  it("windows: the 60 days before today are recent; today to a year ahead is coming soon; undated is out", () => {
    const dates = ["2026-10-05", "2026-10-06", "2026-12-04", "2026-12-05", "2027-12-05", "2027-12-06", "", "2027", "2026-12-5", "soon"];
    const { recent, soon } = feed([[BRAD, dates.map((date, i) => cast("Hero", { id: i + 1, date, title: `T${i + 1}` }))]]);
    expect(ids(recent)).toEqual([3, 2]);
    expect(ids(soon)).toEqual([4, 5]);
  });

  it("drops credits with an empty or whitespace-only title", () => {
    const { recent, soon } = feed([[BRAD, [cast("Hero", { id: 1, title: "" }), cast("Hero", { id: 2, title: "  " }), cast("Hero", { id: 3, title: "Ok" })]]]);
    expect(ids([...recent, ...soon])).toEqual([3]);
  });

  it("drops a person with a blank name", () => {
    const { recent, soon } = feed([[{ ...BRAD, name: " " }, [cast("Hero", { id: 1 })]]]);
    expect([...recent, ...soon]).toEqual([]);
  });

  it("hides titles the user watched, by media type and id", () => {
    const { soon } = feed([[BRAD, [cast("A", { id: 1 }), cast("B", { id: 1, mediaType: "tv" }), cast("C", { id: 2 })]]], ["movie:1"]);
    expect(soon.map((i) => `${i.mediaType}:${i.id}`)).toEqual(["tv:1", "movie:2"]);
  });

  it("keeps one row per title and one reason per person: their best role", () => {
    const credits = [
      cast("Hero"), crew("Writer", "Writing"), crew("Screenplay", "Writing"), crew("Director", "Directing"),
      cast("Villain"), crew("Producer", "Production"),
    ];
    const { soon } = feed([[BRAD, credits]]);
    expect(soon).toEqual([
      { mediaType: "movie", id: 1, title: "Title", posterPath: null, date: "2026-12-10", reasons: ["Directed by Brad Pitt"] },
    ]);
    expect(feed([[BRAD, [cast("Hero"), cast("Villain")]]]).soon[0].reasons).toEqual(["Brad Pitt as Hero"]);
    expect(feed([[BRAD, [crew("Screenplay", "Writing"), cast("")]]]).soon[0].reasons).toEqual(["Written by Brad Pitt"]);
  });

  it("ranks a series' creator above its episode director", () => {
    const series = { mediaType: "tv" as const, genreIds: [18] };
    const credits = [crew("Director", "Directing", series), crew("Writer", "Writing", series), crew("Creator", "Creator", series)];
    expect(feed([[VINCE, credits]]).soon[0].reasons).toEqual(["Created by Vince Gilligan"]);
  });

  it("merges people on one title: reasons by rank, then name", () => {
    const director = { personId: 10, name: "Quentin Tarantino", knownForDepartment: "Directing" };
    const composer = { personId: 11, name: "Hans Zimmer", knownForDepartment: "Sound" };
    const leo = { personId: 6193, name: "Leonardo DiCaprio", knownForDepartment: "Acting" };
    const { soon } = feed([
      [BRAD, [cast("Cliff Booth")]],
      [composer, [crew("Original Music Composer", "Sound")]],
      [leo, [cast("Rick Dalton")]],
      [director, [crew("Director", "Directing"), crew("Writer", "Writing")]],
    ]);
    expect(soon).toHaveLength(1);
    expect(soon[0].reasons).toEqual([
      "Directed by Quentin Tarantino", "Brad Pitt as Cliff Booth", "Leonardo DiCaprio as Rick Dalton", "Hans Zimmer (Original Music Composer)",
    ]);
  });

  it("orders recent newest first and coming soon soonest first, ties by title", () => {
    const credits = [
      cast("x", { id: 1, title: "Beta", date: "2026-11-01" }),
      cast("x", { id: 2, title: "Alpha", date: "2026-11-01" }),
      cast("x", { id: 3, title: "Gamma", date: "2026-12-01" }),
      cast("x", { id: 4, title: "Delta", date: "2027-02-01" }),
      cast("x", { id: 5, title: "Zeta", date: "2026-12-20" }),
      cast("x", { id: 6, title: "Eta", date: "2026-12-20" }),
    ];
    const { recent, soon } = feed([[BRAD, credits]]);
    expect(recent.map((i) => i.title)).toEqual(["Gamma", "Alpha", "Beta"]);
    expect(soon.map((i) => i.title)).toEqual(["Eta", "Zeta", "Delta"]);
  });

  it("worked example: Brad Pitt (person 287) on 2026-12-05", () => {
    const credits = mapPersonCredits(bradPitt as RawCombinedCredits);
    expect(credits).toHaveLength(256);
    expect(credits.filter((c) => creditReason(c, BRAD))).toHaveLength(83);
    expect(credits.filter((c) => c.kind === "crew" && creditReason(c, BRAD))).toEqual([]);
    const { recent, soon } = feed([[BRAD, credits]]);
    expect(recent).toEqual([
      {
        mediaType: "movie",
        id: 1457866,
        title: "THE FURTHER MIS-ADVENTURES OF CLIFF BOOTH",
        posterPath: expect.any(String),
        date: "2026-11-25",
        reasons: ["Brad Pitt as Cliff Booth"],
      },
    ]);
    expect(soon).toEqual([]);
  });

  it("worked example: the same credits on 2026-09-01", () => {
    const { recent, soon } = feed([[BRAD, mapPersonCredits(bradPitt as RawCombinedCredits)]], [], "2026-09-01");
    expect(recent).toEqual([]);
    expect(soon.map((i) => [i.title, i.date, i.reasons])).toEqual([
      ["Heart of the Beast", "2026-09-19", ["Brad Pitt as James Belmont"]],
      ["THE FURTHER MIS-ADVENTURES OF CLIFF BOOTH", "2026-11-25", ["Brad Pitt as Cliff Booth"]],
    ]);
  });

  it("a director and series creator (Vince Gilligan): Pluribus counts as created, his talk shows and self roles never", () => {
    const credits = mapPersonCredits(vinceGilligan as RawCombinedCredits);
    const { recent, soon } = feed([[VINCE, credits]], [], "2025-12-05");
    expect(recent.map((i) => [i.mediaType, i.title, i.date, i.reasons])).toEqual([
      ["tv", "Pluribus", "2025-11-06", ["Created by Vince Gilligan"]],
    ]);
    expect(soon).toEqual([]);
    const counted = credits.filter((c) => c.kind === "cast" && creditReason(c, VINCE)).map((c) => c.title);
    expect(counted).toEqual(["Community", "Penn Zero: Part-Time Hero", "Krapopolis"]);
  });
});

describe("reasonsLine", () => {
  it("shows two reasons and counts the rest", () => {
    expect(reasonsLine(["A"])).toBe("A");
    expect(reasonsLine(["A", "B"])).toBe("A · B");
    expect(reasonsLine(["A", "B", "C"])).toBe("A · B +1 more");
    expect(reasonsLine(["A", "B", "C", "D"])).toBe("A · B +2 more");
  });
});

describe("monthLabel", () => {
  it("names the month and year of a UTC date", () => {
    expect(monthLabel("2026-12-05")).toBe("December 2026");
    expect(monthLabel("2027-01-01")).toBe("January 2027");
  });
});
