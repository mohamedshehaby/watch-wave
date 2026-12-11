import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MediaCard from "@/features/media/MediaCard";
import CollectionProgress from "@/features/movies/CollectionProgress";
import StatusControls from "@/features/library/StatusControls";
import { getSeenKeys, setWatchStatus } from "@/lib/actions/watchStatus";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { MediaSummary } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("@/lib/actions/watchStatus", () => ({
  getSeenKeys: vi.fn(),
  getWatchStatus: vi.fn(),
  setWatchStatus: vi.fn(),
}));
vi.mock("@/lib/actions/favorites", () => ({ toggleFavorite: vi.fn() }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));

const card = (id: number, title: string, mediaType: "movie" | "tv" = "movie"): MediaSummary => ({
  mediaType, id, title, overview: "", posterPath: null, backdropPath: null, releaseDate: "2024-05-01", rating: 7, genres: [],
});
const as = (user: { id: string } | null | undefined) =>
  vi.mocked(useCurrentUser).mockReturnValue({ user, isLoading: user === undefined, error: null } as never);
const show = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

describe("seen marks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    as({ id: "user1" });
    vi.mocked(getSeenKeys).mockResolvedValue({ watched: ["movie:1"], watchlist: ["movie:2", "tv:1"] });
  });

  it.each([[null], [undefined]])("signed out or still loading (%s): no mark, no read, the link untouched", async (user) => {
    as(user);
    const { container } = show(<><MediaCard media={card(1, "Alpha")} /><CollectionProgress ids={[1, 2]} /></>);
    await new Promise((r) => setTimeout(r, 20));
    expect(getSeenKeys).not.toHaveBeenCalled();
    expect(container.querySelector("[data-seen-mark]")).toBeNull();
    expect(container.querySelector("[data-collection-progress]")).toBeNull();
    const link = screen.getByRole("link", { name: "Alpha" });
    expect(link).not.toHaveAttribute("id");
    expect(link).not.toHaveAttribute("aria-labelledby");
  });

  it("marks watched and watchlist titles from one shared read, and joins the link's name", async () => {
    show(
      <>
        <MediaCard media={card(1, "Alpha")} />
        <MediaCard media={card(2, "Beta")} />
        <MediaCard media={card(3, "Gamma")} />
        <MediaCard media={card(1, "Delta", "tv")} />
      </>,
    );
    expect(document.querySelector("[data-seen-mark]")).toBeNull(); // nothing until loaded
    expect(await screen.findByRole("link", { name: "Alpha Watched" })).toHaveAttribute("aria-label", "Alpha");
    expect(screen.getByRole("link", { name: "Beta On your watchlist" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Delta On your watchlist" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gamma" })).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: /^(Watched|On your watchlist)$/ })).toHaveLength(3);
    expect(getSeenKeys).toHaveBeenCalledTimes(1);
  });

  it("seenMark={false} (the library pages) renders no mark and makes no read", async () => {
    show(<MediaCard media={card(1, "Alpha")} seenMark={false} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(getSeenKeys).not.toHaveBeenCalled();
    expect(document.querySelector("[data-seen-mark]")).toBeNull();
  });

  it("an opted-out card stays unmarked even when a browse card has warmed the shared cache", async () => {
    show(<><MediaCard media={card(1, "Alpha")} /><MediaCard media={card(1, "Library copy")} seenMark={false} /></>);
    await screen.findByRole("link", { name: "Alpha Watched" });
    expect(document.querySelectorAll("[data-seen-mark]")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Library copy" })).not.toHaveAttribute("aria-labelledby");
  });

  it("never draws the mark on a card that shows the rating badge (same corner)", async () => {
    show(<><MediaCard media={card(1, "Alpha")} /><MediaCard media={card(1, "Rated")} userRating={8} /></>);
    await screen.findByRole("link", { name: "Alpha Watched" });
    expect(document.querySelectorAll("[data-seen-mark]")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Rated" })).not.toHaveAttribute("aria-labelledby");
  });

  it("the collection line is hidden when none of its parts is watched", async () => {
    show(<><MediaCard media={card(1, "Alpha")} /><CollectionProgress ids={[2, 3]} /></>);
    await screen.findByRole("link", { name: "Alpha Watched" });
    expect(document.querySelector("[data-collection-progress]")).toBeNull();
  });

  it("a keys read still in flight when a write confirms cannot bring back the old state", async () => {
    let answerStale!: (keys: { watched: string[]; watchlist: string[] }) => void;
    vi.mocked(getSeenKeys)
      .mockReturnValueOnce(new Promise((resolve) => { answerStale = resolve; }))
      .mockResolvedValue({ watched: ["movie:2"], watchlist: [] });
    vi.mocked(setWatchStatus).mockResolvedValue({ status: "watched" });
    show(
      <>
        <MediaCard media={card(2, "Beta")} />
        <StatusControls mediaType="movie" tmdbId={2} title="Beta" posterPath={null} initialStatus="watchlist" />
      </>,
    );
    await waitFor(() => expect(getSeenKeys).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Mark as watched" }));
    await screen.findByRole("button", { name: "Mark as unwatched" });
    answerStale({ watched: [], watchlist: ["movie:2"] }); // what the database held before the write
    expect(await screen.findByRole("link", { name: "Beta Watched" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("link", { name: "Beta On your watchlist" })).not.toBeInTheDocument();
    expect(getSeenKeys).toHaveBeenCalledTimes(2);
  });

  it("the collection line counts watched parts from the same read", async () => {
    show(<><MediaCard media={card(1, "Alpha")} /><CollectionProgress ids={[1, 2, 3]} /></>);
    expect(await screen.findByText("You have watched 1 of 3.")).toBeInTheDocument();
    expect(getSeenKeys).toHaveBeenCalledTimes(1);
  });

  it("a confirmed StatusControls write updates the cached keys without another read", async () => {
    vi.mocked(setWatchStatus).mockResolvedValue({ status: "watched" });
    show(
      <>
        <MediaCard media={card(2, "Beta")} />
        <StatusControls mediaType="movie" tmdbId={2} title="Beta" posterPath={null} initialStatus="watchlist" />
      </>,
    );
    await screen.findByRole("link", { name: "Beta On your watchlist" });
    fireEvent.click(screen.getByRole("button", { name: "Mark as watched" }));
    expect(await screen.findByRole("link", { name: "Beta Watched" })).toBeInTheDocument();

    vi.mocked(setWatchStatus).mockResolvedValue({ status: null });
    fireEvent.click(screen.getByRole("button", { name: "Mark as unwatched" }));
    await waitFor(() => expect(document.querySelector("[data-seen-mark]")).toBeNull());
    expect(getSeenKeys).toHaveBeenCalledTimes(1);
  });

  it("a refetch in flight over cached keys cannot drop or undo a confirmed write", async () => {
    type Keys = { watched: string[]; watchlist: string[] };
    let answerStale!: (keys: Keys) => void;
    let answerFresh!: (keys: Keys) => void;
    vi.mocked(getSeenKeys)
      .mockResolvedValueOnce({ watched: [], watchlist: ["movie:2"] })
      .mockReturnValueOnce(new Promise((resolve) => { answerStale = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { answerFresh = resolve; }));
    vi.mocked(setWatchStatus).mockResolvedValue({ status: "watched" });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const cached = () => client.getQueryData<Map<string, string>>(["seenKeys", "user1"])?.get("movie:2");
    render(
      <QueryClientProvider client={client}>
        <MediaCard media={card(2, "Beta")} />
        <StatusControls mediaType="movie" tmdbId={2} title="Beta" posterPath={null} initialStatus="watchlist" />
      </QueryClientProvider>,
    );
    await screen.findByRole("link", { name: "Beta On your watchlist" });
    void client.refetchQueries({ queryKey: ["seenKeys", "user1"] }); // held open
    await waitFor(() => expect(getSeenKeys).toHaveBeenCalledTimes(2));

    // Every cache state from the click on: once "watched" shows, the old mark must never come back.
    const states: (string | undefined)[] = [];
    const unsubscribe = client.getQueryCache().subscribe(() => states.push(cached()));
    fireEvent.click(screen.getByRole("button", { name: "Mark as watched" }));
    await screen.findByRole("button", { name: "Mark as unwatched" });
    // The restarted read is still held open, so this is the patch alone, surviving the cancel.
    await waitFor(() => expect(getSeenKeys).toHaveBeenCalledTimes(3));
    expect(cached()).toBe("watched");
    expect(screen.getByRole("link", { name: "Beta Watched" })).toBeInTheDocument();

    answerStale({ watched: [], watchlist: ["movie:2"] });
    await new Promise((r) => setTimeout(r, 30));
    expect(cached()).toBe("watched");
    answerFresh({ watched: ["movie:2"], watchlist: [] });
    await new Promise((r) => setTimeout(r, 30));
    unsubscribe();
    expect(cached()).toBe("watched");
    expect(states.slice(states.indexOf("watched")).every((state) => state === "watched")).toBe(true);
  });

  it("an unauthenticated answer leaves the cached keys alone", async () => {
    vi.mocked(setWatchStatus).mockResolvedValue({ error: "unauthenticated" });
    show(
      <>
        <MediaCard media={card(2, "Beta")} />
        <StatusControls mediaType="movie" tmdbId={2} title="Beta" posterPath={null} initialStatus="watchlist" />
      </>,
    );
    await screen.findByRole("link", { name: "Beta On your watchlist" });
    fireEvent.click(screen.getByRole("button", { name: "Mark as watched" }));
    await waitFor(() => expect(setWatchStatus).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole("link", { name: "Beta On your watchlist" })).toBeInTheDocument();
  });
});
