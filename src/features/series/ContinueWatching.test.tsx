import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import ContinueWatching from "@/features/series/ContinueWatching";

const { getLastWatchedPerShow, getTvShowDetails, getSeasonDetails } = vi.hoisted(() => ({
  getLastWatchedPerShow: vi.fn(),
  getTvShowDetails: vi.fn(),
  getSeasonDetails: vi.fn(),
}));
vi.mock("@/lib/actions/episodes", () => ({ getLastWatchedPerShow }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails }));
vi.mock("@/lib/tmdb/seasons", () => ({ getSeasonDetails }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const last = (showId: number, seasonNumber: number, episodeNumber: number) => ({
  showId, seasonNumber, episodeNumber, watchedAt: new Date("2026-12-01"),
});
const show = (id: number) => ({
  id, title: `Show ${id}`, posterPath: `/p${id}.jpg`,
  seasons: [1, 2].map((n) => ({ seasonNumber: n, episodeCount: 3 })),
});
const season = (seasonNumber: number) => ({
  seasonNumber,
  episodes: [1, 2, 3].map((episodeNumber) => ({ episodeNumber, airDate: "2020-01-01" })),
});

async function renderRow() {
  return render(await ContinueWatching());
}
const hrefs = () => screen.queryAllByRole("link").map((a) => a.getAttribute("href"));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  getLastWatchedPerShow.mockResolvedValue([]);
  getTvShowDetails.mockImplementation(async (id: number) => show(id));
  getSeasonDetails.mockImplementation(async (_id: number, n: number) => season(n));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("ContinueWatching", () => {
  it("renders nothing and calls no TMDB function without watch history", async () => {
    const { container } = await renderRow();
    expect(container).toBeEmptyDOMElement();
    expect(getTvShowDetails).not.toHaveBeenCalled();
  });

  it("asks for 12 candidates", async () => {
    await renderRow();
    expect(getLastWatchedPerShow).toHaveBeenCalledWith(12);
  });

  it("links each card to the next episode and labels it", async () => {
    getLastWatchedPerShow.mockResolvedValue([last(1399, 1, 2)]);
    await renderRow();
    expect(screen.getByRole("heading", { name: "Continue Watching" })).toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/series/1399/season/1/episode/3");
    expect(link).toHaveTextContent("Show 1399");
    expect(link).toHaveTextContent("S1 · E3");
    expect(link.querySelector("img")).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/w342/p1399.jpg",
    );
    expect(getSeasonDetails).toHaveBeenCalledTimes(1);
  });

  it("marks a card whose next episode aired after the last watch and before today, at the end of its link name", async () => {
    vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
    const dates: Record<string, string> = { "1399:3": "2026-12-02", "8:2": "2026-12-03" };
    getLastWatchedPerShow.mockResolvedValue([last(1399, 1, 2), last(7, 1, 1), last(8, 1, 1)]);
    getSeasonDetails.mockImplementation(async (id: number, n: number) => ({
      seasonNumber: n,
      episodes: [1, 2, 3].map((episodeNumber) => ({
        episodeNumber, airDate: dates[`${id}:${episodeNumber}`] ?? "2020-01-01",
      })),
    }));
    await renderRow();
    const [fresh, old, today] = screen.getAllByRole("link");
    expect(fresh).toHaveAttribute("href", "/series/1399/season/1/episode/3");
    expect(within(fresh).getByText("New episode")).toBeInTheDocument();
    expect(fresh).toHaveAccessibleName(/New episode$/);
    expect(old).toHaveAttribute("href", "/series/7/season/1/episode/2");
    expect(old).not.toHaveTextContent("New episode");
    // Dated today (UTC) and listed, but no pill: it may not be out yet in a viewer's evening west of UTC.
    expect(today).toHaveAttribute("href", "/series/8/season/1/episode/2");
    expect(today).not.toHaveTextContent("New episode");
  });

  it("rolls to the next season with a second fetch, never a third", async () => {
    getLastWatchedPerShow.mockResolvedValue([last(1399, 1, 3)]);
    await renderRow();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/series/1399/season/2/episode/1");
    expect(getSeasonDetails).toHaveBeenCalledTimes(2);
  });

  it("drops a finished show without leaving the row short", async () => {
    getLastWatchedPerShow.mockResolvedValue([1, 2, 3, 4, 5, 6, 7].map((id) => (id === 2 ? last(id, 2, 3) : last(id, 1, 1))));
    await renderRow();
    expect(screen.getAllByRole("link")).toHaveLength(6);
  });

  it("shows at most 6 cards, most recently watched first", async () => {
    const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    getLastWatchedPerShow.mockResolvedValue(ids.map((id) => last(id, 1, 1)));
    await renderRow();
    expect(hrefs()).toEqual(ids.slice(0, 6).map((id) => `/series/${id}/season/1/episode/2`));
  });

  it("drops only the show whose TMDB fetch fails", async () => {
    getLastWatchedPerShow.mockResolvedValue([last(1, 1, 1), last(2, 1, 1)]);
    getTvShowDetails.mockImplementation(async (id: number) => {
      if (id === 1) throw new Error("404");
      return show(id);
    });
    await renderRow();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(console.warn).toHaveBeenCalled();
  });

  it("renders nothing and warns when the action throws", async () => {
    getLastWatchedPerShow.mockRejectedValue(new Error("db down"));
    const { container } = await renderRow();
    expect(container).toBeEmptyDOMElement();
    expect(console.warn).toHaveBeenCalled();
  });

  it("renders nothing when every candidate is finished", async () => {
    getLastWatchedPerShow.mockResolvedValue([last(1, 2, 3)]);
    const { container } = await renderRow();
    expect(container).toBeEmptyDOMElement();
  });
});
