import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import FollowFeed from "@/features/following/FollowFeed";
import type { FollowedPerson } from "@/lib/follows";
import type { PersonCredit } from "@/lib/types";

const { getPersonCredits } = vi.hoisted(() => ({ getPersonCredits: vi.fn() }));
vi.mock("@/lib/tmdb/people", () => ({ getPersonCredits }));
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
const creditsBy = (map: Record<number, PersonCredit[] | Error>) =>
  getPersonCredits.mockImplementation(async (id: number) => {
    const v = map[id];
    if (v instanceof Error) throw v;
    return v ?? [];
  });
const rows = () => screen.queryAllByRole("listitem");
const hrefs = () => rows().map((li) => within(li).getByRole("link").getAttribute("href"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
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
    expect(getPersonCredits.mock.calls.map((c) => c[0])).toEqual([287, 525]);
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
