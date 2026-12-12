import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import FollowFeed from "@/features/following/FollowFeed";
import type { FollowedPerson } from "@/lib/follows";
import type { PersonCredit } from "@/lib/types";

const { getFollowCredits, i18n } = vi.hoisted(() => ({ getFollowCredits: vi.fn(), i18n: { locale: "en" as "en" | "ar" } }));
vi.mock("@/lib/tmdb/people", () => ({ getFollowCredits }));
// The setup file's translator is English only; this one follows `i18n.locale`, so the feed can be rendered in Arabic.
vi.mock("next-intl", async () => {
  const { createTranslator } = await import("use-intl/core");
  const { messages } = await import("@/i18n/messages");
  const translator = (namespace?: string) =>
    createTranslator({ locale: i18n.locale, messages: messages[i18n.locale], namespace: namespace as never, timeZone: "UTC" });
  return { useLocale: () => i18n.locale, useTranslations: translator };
});
vi.mock("next-intl/server", async () => {
  const { useTranslations: translator } = await import("next-intl");
  return { getLocale: async () => i18n.locale, getTranslations: async (namespace?: string) => translator(namespace as never) };
});
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const BRAD: FollowedPerson = { personId: 287, name: "Brad Pitt", profilePath: "/b.jpg", knownForDepartment: "Acting" };
const NOLAN: FollowedPerson = { personId: 525, name: "Christopher Nolan", profilePath: null, knownForDepartment: "Directing" };
const LEO: FollowedPerson = { personId: 6193, name: "Leonardo DiCaprio", profilePath: null, knownForDepartment: "Acting" };

type Over = Partial<Omit<Extract<PersonCredit, { kind: "cast" }>, "kind">>;
const cast = (id: number, date: string, character: string, over: Over = {}): PersonCredit => ({
  kind: "cast", mediaType: "movie", id, title: `Title ${id}`, posterPath: `/p${id}.jpg`, date, genreIds: [], adult: false, character, ...over,
});
const directed = (id: number, date: string): PersonCredit => ({
  kind: "crew", mediaType: "movie", id, title: `Title ${id}`, posterPath: null, date, genreIds: [], adult: false, job: "Director", department: "Directing",
});
// TMDB's English name for each person: what a character played as oneself is credited as.
const CREDITED: Record<number, string> = { 1: "Dede Gardner", 287: "Brad Pitt", 525: "Christopher Nolan", 6193: "Leonardo DiCaprio" };
const creditsBy = (map: Record<number, PersonCredit[] | Error>) =>
  getFollowCredits.mockImplementation(async (id: number) => {
    const v = map[id];
    if (v instanceof Error) throw v;
    return { name: CREDITED[id], credits: v ?? [] };
  });
const rows = () => screen.queryAllByRole("listitem");
const hrefs = () => rows().map((li) => within(li).getByRole("link").getAttribute("href"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
  i18n.locale = "en";
  creditsBy({});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("FollowFeed", () => {
  it("renders Recently released then Coming soon under month labels; each row links to the title and says why", async () => {
    creditsBy({
      287: [cast(1, "2026-11-25", "Cliff Booth"), cast(2, "2027-01-15", "", { mediaType: "tv", title: "A Series" })],
      525: [directed(3, "2026-12-18")],
    });
    render(await FollowFeed({ people: [BRAD, NOLAN], watched: [] }));
    expect(getFollowCredits.mock.calls.map((c) => [c[0], c[1]])).toEqual([[287, "en"], [525, "en"]]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Recently released", "Coming soon"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "November 2026", "December 2026", "January 2027",
    ]);
    expect(hrefs()).toEqual(["/movies/1", "/movies/3", "/series/2"]);
    const [first, second, third] = rows();
    expect(first).toHaveTextContent("Title 1");
    expect(first).toHaveTextContent("Movie · Wed, Nov 25");
    expect(first).toHaveTextContent("Brad Pitt as Cliff Booth");
    expect(first.querySelector("img")).toHaveAttribute("src", "https://image.tmdb.org/t/p/w92/p1.jpg");
    expect(second).toHaveTextContent("Directed by Christopher Nolan");
    expect(second.querySelector("img")).toBeNull();
    expect(third).toHaveTextContent("Series · Fri, Jan 15");
    expect(third).toHaveTextContent("With Brad Pitt");
    expect(document.querySelectorAll("[data-following-section]")).toHaveLength(2);
    expect(screen.queryByText(/^Nothing new/)).not.toBeInTheDocument();
  });

  it("shows two reasons and counts the rest when several people share a title", async () => {
    creditsBy({ 287: [cast(1, "2026-12-20", "Cliff Booth")], 525: [directed(1, "2026-12-20")], 6193: [cast(1, "2026-12-20", "Rick Dalton")] });
    render(await FollowFeed({ people: [BRAD, NOLAN, LEO], watched: [] }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Directed by Christopher Nolan · Brad Pitt as Cliff Booth +1 more");
  });

  it("isolates each name, character and job in <bdi>", async () => {
    const producer: FollowedPerson = { personId: 1, name: "Dede Gardner", profilePath: null, knownForDepartment: "Production" };
    const produced: PersonCredit = {
      kind: "crew", mediaType: "movie", id: 1, title: "Title 1", posterPath: null, date: "2026-12-20", genreIds: [], adult: false,
      job: "Producer", department: "Production",
    };
    creditsBy({ 287: [cast(1, "2026-12-20", "Cliff Booth")], 1: [produced] });
    render(await FollowFeed({ people: [BRAD, producer], watched: [] }));
    expect(rows()[0]).toHaveTextContent("Brad Pitt as Cliff Booth · Dede Gardner (Producer)");
    expect(Array.from(rows()[0].querySelectorAll("bdi"), (b) => b.textContent)).toEqual(["Brad Pitt", "Cliff Booth", "Dede Gardner", "Producer"]);
  });

  it("renders in Arabic: sections, UTC month and date labels, one reasons message with its plural", async () => {
    i18n.locale = "ar";
    const names = ["A", "B", "C", "D"].map((n, i): FollowedPerson => ({ personId: 100 + i, name: n, profilePath: null, knownForDepartment: "Acting" }));
    creditsBy({
      287: [cast(1, "2026-11-25", "Cliff Booth", { title: "مغامرات كليف بوث" })],
      525: [directed(1, "2026-11-25"), directed(3, "2026-12-18")],
      6193: [cast(1, "2026-11-25", "Rick Dalton")],
      ...Object.fromEntries(names.map((p) => [p.personId, [cast(3, "2026-12-18", "")]])),
    });
    render(await FollowFeed({ people: [{ ...BRAD, name: "براد بيت" }, NOLAN, LEO, ...names], watched: [] }));
    expect(getFollowCredits.mock.calls[0]).toEqual([287, "ar"]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["صدرت مؤخرًا", "قريبًا"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["نوفمبر 2026", "ديسمبر 2026"]);
    const [first, second] = rows();
    expect(first).toHaveTextContent("مغامرات كليف بوث");
    expect(first).toHaveTextContent("فيلم · الأربعاء، 25 نوفمبر");
    expect(first).toHaveTextContent("إخراج Christopher Nolan · Leonardo DiCaprio بدور Rick Dalton · وشخص آخر");
    expect(second).toHaveTextContent("إخراج Christopher Nolan · بمشاركة A · و3 أشخاص آخرين");
    expect(first.textContent).not.toMatch(/Directed|more|Movie|\bas\b/);
  });

  it("drops a role played as oneself for a person followed from an Arabic page (Arabic name, English character)", async () => {
    creditsBy({ 287: [cast(1, "2026-12-20", "Brad Pitt"), cast(2, "2026-12-21", "Cliff Booth")] });
    render(await FollowFeed({ people: [{ ...BRAD, name: "براد بيت" }], watched: [] }));
    expect(hrefs()).toEqual(["/movies/2"]);
  });

  it("names a person followed from an Arabic page by TMDB's English name on an English page, and by the snapshot on an Arabic one", async () => {
    creditsBy({ 287: [cast(1, "2026-12-20", "Cliff Booth")] });
    const { unmount } = render(await FollowFeed({ people: [{ ...BRAD, name: "براد بيت" }], watched: [] }));
    expect(rows()[0]).toHaveTextContent("Brad Pitt as Cliff Booth");
    expect(rows()[0].textContent).not.toContain("براد بيت");
    unmount();
    i18n.locale = "ar";
    render(await FollowFeed({ people: [{ ...BRAD, name: "براد بيت" }], watched: [] }));
    expect(rows()[0]).toHaveTextContent("براد بيت بدور Cliff Booth");
  });

  it("still matches the stored name on an English page: a renamed person playing their old name is a self appearance", async () => {
    creditsBy({ 287: [cast(1, "2026-12-20", "William Bradley Pitt"), cast(2, "2026-12-21", "Cliff Booth")] });
    render(await FollowFeed({ people: [{ ...BRAD, name: "William Bradley Pitt" }], watched: [] }));
    expect(hrefs()).toEqual(["/movies/2"]);
    expect(rows()[0]).toHaveTextContent("Brad Pitt as Cliff Booth");
  });

  it("says nothing is new and offers Try again in Arabic", async () => {
    i18n.locale = "ar";
    creditsBy({ 287: [cast(1, "2019-07-26", "Cliff Booth")] });
    const { unmount } = render(await FollowFeed({ people: [BRAD], watched: [] }));
    expect(screen.getByText("لا جديد ولا أعمال قادمة ممن تتابعهم.")).toBeInTheDocument();
    unmount();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    creditsBy({ 287: new Error("down") });
    render(await FollowFeed({ people: [BRAD], watched: [] }));
    expect(screen.getByText("تعذّر تحميل الإصدارات الجديدة حاليًا.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "أعد المحاولة" })).toBeInTheDocument();
  });

  it("hides an empty section and titles already watched", async () => {
    creditsBy({ 287: [cast(1, "2026-11-25", "A"), cast(2, "2026-12-24", "B")] });
    render(await FollowFeed({ people: [BRAD], watched: ["movie:1"] }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Coming soon"]);
    expect(hrefs()).toEqual(["/movies/2"]);
  });

  it("says so when nothing is new or coming up", async () => {
    creditsBy({ 287: [cast(1, "2019-07-26", "Cliff Booth")] });
    render(await FollowFeed({ people: [BRAD], watched: [] }));
    expect(screen.getByText("Nothing new or coming up from the people you follow.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
  });

  it("skips a person whose credits fail to load, with one warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    creditsBy({ 287: new Error("TMDB 404"), 525: [directed(3, "2026-12-18")] });
    render(await FollowFeed({ people: [BRAD, NOLAN], watched: [] }));
    expect(hrefs()).toEqual(["/movies/3"]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("287");
  });

  it("when every lookup fails, says so with a full-reload Try again instead of claiming nothing is new", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    creditsBy({ 287: new Error("down"), 525: new Error("down") });
    render(await FollowFeed({ people: [BRAD, NOLAN], watched: [] }));
    expect(screen.getByText("Could not load new releases right now.")).toBeInTheDocument();
    const retry = screen.getByRole("link", { name: "Try again" });
    expect(retry).toHaveAttribute("href", "/following");
    expect(screen.queryByText(/^Nothing new/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
  });
});
