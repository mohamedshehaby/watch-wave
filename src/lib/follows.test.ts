import { describe, expect, it } from "vitest";
import { createTranslator } from "use-intl/core";
import bradPittBothLanguages from "@/features/following/__fixtures__/person-287-feed-en-ar.json";
import { messages } from "@/i18n/messages";
import bradPitt from "@/lib/tmdb/__fixtures__/person-287-combined-credits.json";
import vinceGilligan from "@/lib/tmdb/__fixtures__/person-66633-combined-credits.json";
import {
  buildFollowFeed,
  creditReason,
  monthLabel,
  type FeedItem,
  type FeedReason,
  type FollowPerson,
} from "@/lib/follows";
import { localizeCredits, mapPersonCredits } from "@/lib/tmdb/people";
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

// A reason is a kind; these tests read it as the sentence the feed shows, through the real messages
// (tags dropped), so they also pin the English wording and the Arabic one.
const sayIn = (locale: "en" | "ar") => {
  const t = createTranslator({ locale, messages: messages[locale], namespace: "people.feed.reason" });
  const bdi = (chunks: string) => chunks;
  return (r: FeedReason): string =>
    r.kind === "as" ? t.markup("as", { name: r.name, character: r.character, bdi })
    : r.kind === "job" ? t.markup("job", { name: r.name, job: r.job, bdi })
    : t.markup(r.kind, { name: r.name, bdi });
};
const say = sayIn("en");
const label = (credit: PersonCredit, person: FollowPerson = BRAD) => {
  const found = creditReason(credit, person);
  return found ? say(found.reason) : null;
};

type Spoken = Omit<FeedItem, "reasons"> & { reasons: string[] };
const spoken = (item: FeedItem, in_ = say): Spoken => ({ ...item, reasons: item.reasons.map(in_) });
const feed = (entries: [FollowPerson, PersonCredit[]][], watched: string[] = [], today = TODAY) => {
  const { recent, soon } = buildFollowFeed(entries.map(([person, credits]) => ({ person, credits })), new Set(watched), today);
  return { recent: recent.map((i) => spoken(i)), soon: soon.map((i) => spoken(i)) };
};
const ids = (items: { id: number }[]) => items.map((i) => i.id);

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

  it("returns a kind and its parts, never a sentence", () => {
    expect(creditReason(cast("Cliff Booth"), BRAD)).toEqual({ rank: 3, reason: { kind: "as", name: "Brad Pitt", character: "Cliff Booth" } });
    expect(creditReason(cast(""), BRAD)).toEqual({ rank: 3, reason: { kind: "with", name: "Brad Pitt" } });
    expect(creditReason(crew("Creator", "Creator"), BRAD)).toEqual({ rank: 0, reason: { kind: "created", name: "Brad Pitt" } });
    expect(creditReason(crew("Director", "Directing"), BRAD)).toEqual({ rank: 1, reason: { kind: "directed", name: "Brad Pitt" } });
    expect(creditReason(crew("Story", "Writing"), BRAD)).toEqual({ rank: 2, reason: { kind: "written", name: "Brad Pitt" } });
    expect(creditReason(crew("Producer", "Production"), { ...BRAD, knownForDepartment: "Production" })).toEqual({
      rank: 4, reason: { kind: "job", name: "Brad Pitt", job: "Producer" },
    });
  });

  it("is not fooled by a job named like an Object.prototype member", () => {
    for (const job of ["constructor", "toString", "__proto__"]) expect(creditReason(crew(job, "Crew"), BRAD)).toBeNull();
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

describe("monthLabel", () => {
  it("names the month and year of a UTC date", () => {
    expect(monthLabel("2026-12-05")).toBe("December 2026");
    expect(monthLabel("2027-01-01")).toBe("January 2027");
  });

  it("names it in Arabic with Latin digits and the Gregorian calendar", () => {
    expect(monthLabel("2026-12-05", "ar")).toBe("ديسمبر 2026");
    expect(monthLabel("2027-01-01", "ar")).toBe("يناير 2027");
  });
});

// TMDB translates a person's name ("براد بيت") and the titles under language=ar-SA, but not `character`,
// `job`, `department` or `genre_ids`. Recorded 2026-12-12 from /person/287 (en-US, with combined_credits
// appended) and /person/287/combined_credits (ar-SA), trimmed to recent credits and self appearances.
describe("the rules on an Arabic page", () => {
  const { english, arabic } = bradPittBothLanguages as unknown as Record<"english" | "arabic", { name: string; known_for_department: string; combined_credits: RawCombinedCredits }>;
  const rules = mapPersonCredits(english.combined_credits);
  const localized = mapPersonCredits(arabic.combined_credits);
  // What a follow made on /ar/people/287 stores, plus the English name the feed reads from TMDB.
  const BRAD_AR: FollowPerson = { personId: 287, name: arabic.name, knownForDepartment: arabic.known_for_department, creditedName: english.name };
  const RECORDED = "2026-12-12";

  it("pins what TMDB translates: the name and some titles, never the fields the rules match on", () => {
    expect([english.name, arabic.name]).toEqual(["Brad Pitt", "براد بيت"]);
    expect(arabic.known_for_department).toBe("Acting");
    expect(localized).toHaveLength(rules.length);
    const matched = (c: PersonCredit) => [c.kind, c.mediaType, c.id, c.date, c.genreIds, c.adult, c.kind === "cast" ? c.character : [c.job, c.department]];
    expect(localized.map(matched)).toEqual(rules.map(matched));
    expect(localized.filter((c, i) => c.title !== rules[i].title).length).toBeGreaterThan(5);
  });

  it("drops a role played as oneself when the stored name is Arabic and TMDB's character is 'Brad Pitt'", () => {
    const asHimself = rules.filter((c) => c.kind === "cast" && /^brad pitt/i.test(c.character));
    expect(asHimself.length).toBeGreaterThanOrEqual(5);
    for (const credit of asHimself) {
      expect(creditReason(credit, BRAD_AR)).toBeNull();
      // Without the English name the Arabic snapshot alone lets it through: the bug this guards against.
      expect(creditReason(credit, { ...BRAD_AR, creditedName: undefined })).not.toBeNull();
    }
    // The Arabic name itself still counts, should TMDB ever translate a character.
    expect(creditReason(cast("براد بيت"), BRAD_AR)).toBeNull();
    expect(creditReason(cast("Cliff Booth"), { ...BRAD_AR, creditedName: " " })).not.toBeNull();
  });

  it("builds the same feed in both languages: English rules, Arabic titles and wording", () => {
    const en = buildFollowFeed([{ person: { ...BRAD, creditedName: english.name }, credits: rules }], new Set(), RECORDED);
    const ar = buildFollowFeed([{ person: BRAD_AR, credits: localizeCredits(rules, localized) }], new Set(), RECORDED);
    const keys = (items: FeedItem[]) => items.map((i) => [i.mediaType, i.id, i.date, i.reasons.map((r) => r.kind)]);
    expect(keys(ar.recent)).toEqual(keys(en.recent));
    expect(keys(ar.soon)).toEqual(keys(en.soon));
    expect(en.recent.map((i) => [i.title, i.reasons.map(say)])).toEqual([
      ["THE FURTHER MIS-ADVENTURES OF CLIFF BOOTH", ["Brad Pitt as Cliff Booth"]],
    ]);
    expect(en.soon.map((i) => [i.title, i.reasons.map(say)])).toEqual([["The Riders", ["Brad Pitt as Fred Scully"]]]);
    const sayAr = sayIn("ar");
    expect(ar.recent.map((i) => [i.title, i.reasons.map(sayAr)])).toEqual([["مغامرات كليف بوث", ["براد بيت بدور Cliff Booth"]]]);
    expect(ar.soon.map((i) => [i.title, i.reasons.map(sayAr)])).toEqual([["The Riders", ["براد بيت بدور Fred Scully"]]]);
  });

  it("words every kind in Arabic", () => {
    const sayAr = sayIn("ar");
    const name = "براد بيت";
    expect(sayAr({ kind: "created", name })).toBe("ابتكار براد بيت");
    expect(sayAr({ kind: "directed", name })).toBe("إخراج براد بيت");
    expect(sayAr({ kind: "written", name })).toBe("تأليف براد بيت");
    expect(sayAr({ kind: "with", name })).toBe("بمشاركة براد بيت");
    expect(sayAr({ kind: "job", name, job: "Producer" })).toBe("براد بيت (Producer)");
  });
});
