import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import UpcomingView from "@/features/upcoming/UpcomingView";
import type { EpisodeAiring } from "@/lib/types";

const { getCurrentUser, getFollowedShowIds, getWatchedEpisodeKeys, getDetailsSettled, getCalendarFeed } = vi.hoisted(() => ({
  getCalendarFeed: vi.fn(),
  getCurrentUser: vi.fn(),
  getFollowedShowIds: vi.fn(),
  getWatchedEpisodeKeys: vi.fn(),
  getDetailsSettled: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser }));
vi.mock("@/lib/actions/upcoming", () => ({ getFollowedShowIds, getWatchedEpisodeKeys }));
vi.mock("@/lib/tmdb/details", () => ({ getDetailsSettled }));
vi.mock("@/lib/actions/calendarFeed", () => ({ getCalendarFeed }));
vi.mock("@/features/upcoming/CalendarFeedControl", () => ({
  default: ({ token }: { token: string | null }) => <div data-testid="calendar-feed" data-token={String(token)} />,
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const ep = (seasonNumber: number, episodeNumber: number, airDate: string | null, name = `Ep ${episodeNumber}`): EpisodeAiring => ({
  seasonNumber, episodeNumber, name, airDate, stillPath: null,
});
const tv = (id: number, title: string, last: EpisodeAiring | null, next: EpisodeAiring | null = null) => ({
  row: { mediaType: "tv", tmdbId: id },
  media: { mediaType: "tv", id, title, posterPath: `/p${id}.jpg`, lastEpisode: last, nextEpisode: next },
});
const shows = (...list: ReturnType<typeof tv>[]) => {
  getFollowedShowIds.mockResolvedValue(list.map((s) => s.media.id));
  getDetailsSettled.mockResolvedValue(list);
};
const rowHrefs = () =>
  screen.queryAllByRole("listitem").map((li) => within(li).getByRole("link").getAttribute("href"));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T12:00:00Z"));
  getCurrentUser.mockResolvedValue({ id: "u1" });
  getWatchedEpisodeKeys.mockResolvedValue([]);
  getCalendarFeed.mockResolvedValue({ token: null });
  shows();
});

describe("UpcomingView", () => {
  it("redirects to /auth signed out before reading anything", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(UpcomingView()).rejects.toThrow("REDIRECT:/auth");
    expect(getFollowedShowIds).not.toHaveBeenCalled();
    expect(getDetailsSettled).not.toHaveBeenCalled();
    expect(getWatchedEpisodeKeys).not.toHaveBeenCalled();
    expect(getCalendarFeed).not.toHaveBeenCalled();
  });

  it("hands the calendar control the feed's state, also on the empty page", async () => {
    getCalendarFeed.mockResolvedValue({ token: "tok" });
    render(await UpcomingView());
    expect(screen.getByTestId("calendar-feed")).toHaveAttribute("data-token", "tok");
    expect(screen.getByText("Nothing new or upcoming for the series you follow.")).toBeInTheDocument();
  });

  it("renders the page without the control when the feed's state cannot be read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getCalendarFeed.mockRejectedValue(new Error("relation does not exist"));
    shows(tv(1, "Alpha", null, ep(1, 1, "2026-12-05")));
    render(await UpcomingView());
    expect(screen.queryByTestId("calendar-feed")).not.toBeInTheDocument();
    expect(rowHrefs()).toEqual(["/series/1/season/1/episode/1"]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("checks the 60 most recently active series as tv shows and says so when there are more", async () => {
    const ids = Array.from({ length: 61 }, (_, i) => i + 1);
    getFollowedShowIds.mockResolvedValue(ids);
    getDetailsSettled.mockResolvedValue([tv(1, "Alpha", null)]);
    render(await UpcomingView());
    expect(getFollowedShowIds).toHaveBeenCalledWith(61);
    const [rows, what] = getDetailsSettled.mock.calls[0];
    expect(what).toBe("upcoming");
    expect(rows).toEqual(ids.slice(0, 60).map((tmdbId) => ({ mediaType: "tv", tmdbId })));
    expect(getWatchedEpisodeKeys).toHaveBeenCalledWith(ids.slice(0, 60));
    expect(screen.getByText("Showing your 60 most recently active series.")).toBeInTheDocument();
  });

  it("renders the three sections in order, a label per date, and rows linking to the episode", async () => {
    shows(
      tv(1, "Alpha", ep(2, 5, "2026-12-02"), ep(2, 6, "2026-12-09")),
      tv(2, "Beta", null, ep(1, 1, "2026-12-04")),
      tv(3, "Gamma", null, ep(3, 1, "2027-01-14", "")),
    );
    render(await UpcomingView());
    expect(screen.getByRole("heading", { level: 1, name: "Upcoming episodes" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Recently aired", "This week", "Later",
    ]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Wed, Dec 2", "Fri, Dec 4", "Wed, Dec 9", "Thu, Jan 14",
    ]);
    expect(rowHrefs()).toEqual([
      "/series/1/season/2/episode/5",
      "/series/2/season/1/episode/1",
      "/series/1/season/2/episode/6",
      "/series/3/season/3/episode/1",
    ]);
    const first = screen.getAllByRole("listitem")[0];
    expect(first).toHaveTextContent("Alpha");
    expect(first).toHaveTextContent("S2 · E5 — Ep 5");
    expect(first.querySelector("img")).toHaveAttribute("src", "https://image.tmdb.org/t/p/w92/p1.jpg");
    expect(screen.getAllByRole("listitem")[3]).toHaveTextContent(/S3 · E1$/);
    expect(screen.queryByText(/^Nothing new or upcoming/)).not.toBeInTheDocument();
    expect(screen.queryByText(/most recently active/)).not.toBeInTheDocument();
  });

  it("hides an empty section and an episode already watched", async () => {
    shows(tv(1, "Alpha", ep(2, 5, "2026-12-02"), ep(2, 6, "2026-12-05")));
    getWatchedEpisodeKeys.mockResolvedValue(["1:2:5"]);
    render(await UpcomingView());
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["This week"]);
    expect(screen.getByRole("heading", { level: 3, name: "Sat, Dec 5" })).toBeInTheDocument();
    expect(rowHrefs()).toEqual(["/series/1/season/2/episode/6"]);
  });

  it("shows the empty state, with ways out, when nothing is in range", async () => {
    shows(tv(1399, "Game of Thrones", ep(8, 6, "2019-05-19")));
    render(await UpcomingView());
    expect(screen.getByText("Nothing new or upcoming for the series you follow.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse series" })).toHaveAttribute("href", "/series");
    expect(screen.getByRole("link", { name: "Your watchlist" })).toHaveAttribute("href", "/watchlist");
  });

  it("throws when series are followed but every lookup failed, so error.tsx offers Try again", async () => {
    getFollowedShowIds.mockResolvedValue([1, 2]);
    getDetailsSettled.mockResolvedValue([]);
    await expect(UpcomingView()).rejects.toThrow("Could not load any followed series");
  });

  it("shows the empty state when nothing is followed", async () => {
    render(await UpcomingView());
    expect(screen.getByText("Nothing new or upcoming for the series you follow.")).toBeInTheDocument();
  });
});
