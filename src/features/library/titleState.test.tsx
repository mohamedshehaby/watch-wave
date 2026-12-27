import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import type { TitleState } from "@/lib/actions/titleState";

const m = vi.hoisted(() => ({ getTitleState: vi.fn(), useCurrentUser: vi.fn() }));
vi.mock("@/lib/actions/titleState", () => ({ getTitleState: m.getTitleState }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: m.useCurrentUser }));
vi.mock("@/lib/actions/watchStatus", () => ({ setWatchStatus: vi.fn() }));
vi.mock("@/lib/actions/ratings", () => ({ setRating: vi.fn() }));
vi.mock("@/lib/actions/customLists", () => ({ setListMembership: vi.fn(), createList: vi.fn() }));
vi.mock("@/lib/actions/favorites", () => ({ toggleFavorite: vi.fn() }));
vi.mock("@/lib/actions/notes", () => ({ setNote: vi.fn() }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { loadTitleState } from "@/features/library/titleState";
import HeroLibraryControls from "@/features/library/HeroLibraryControls";
import DetailFavoriteButton from "@/features/favorites/DetailFavoriteButton";
import TitleNote from "@/features/notes/TitleNote";

const state: TitleState = {
  status: "watchlist",
  rating: 8,
  lists: [{ id: "a", name: "Weekend picks", itemCount: 3, hasTitle: true }],
  favorite: true,
  note: { body: "Watch with Sam", updatedAt: "2026-12-20T10:00:00.000Z" },
};
const media = { mediaType: "movie" as const, tmdbId: 603, title: "The Matrix", posterPath: null };
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const page = (client: QueryClient) =>
  render(
    <QueryClientProvider client={client}>
      <HeroLibraryControls {...media} />
      <DetailFavoriteButton {...media} />
      <TitleNote {...media} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  m.useCurrentUser.mockReturnValue({ user: { id: "u1" }, isLoading: false, error: null });
  m.getTitleState.mockResolvedValue(state);
});

describe("loadTitleState", () => {
  it("shares one request between everything that asks while it is in flight", async () => {
    const client = newClient();
    const answers = await Promise.all([1, 2, 3, 4, 5].map(() => loadTitleState(client, "movie", 603, "u1")));
    expect(m.getTitleState).toHaveBeenCalledTimes(1);
    expect(m.getTitleState).toHaveBeenCalledWith("movie", 603, "u1");
    for (const answer of answers) expect(answer).toBe(state);
  });

  it("keeps nothing once it has answered: a later read asks the server again", async () => {
    const client = newClient();
    await loadTitleState(client, "movie", 603, "u1");
    m.getTitleState.mockResolvedValue({ ...state, rating: 3 });
    await expect(loadTitleState(client, "movie", 603, "u1")).resolves.toMatchObject({ rating: 3 });
    expect(m.getTitleState).toHaveBeenCalledTimes(2);
  });

  it("asks separately for another title or another user", async () => {
    const client = newClient();
    await Promise.all([
      loadTitleState(client, "movie", 603, "u1"),
      loadTitleState(client, "tv", 603, "u1"),
      loadTitleState(client, "movie", 603, "u2"),
    ]);
    expect(m.getTitleState).toHaveBeenCalledTimes(3);
  });
});

describe("a detail page's controls", () => {
  it("all load from one server action, each under its own query key", async () => {
    const client = newClient();
    page(client);

    expect(await screen.findByRole("button", { name: "Remove from watchlist" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Remove from favorites" })).toBeInTheDocument();
    expect(await screen.findByText("Watch with Sam")).toBeInTheDocument();
    await waitFor(() =>
      expect(client.getQueryData(["listsForTitle", "u1", "movie", 603])).toEqual(state.lists),
    );

    expect(m.getTitleState).toHaveBeenCalledTimes(1);
    expect(m.getTitleState).toHaveBeenCalledWith("movie", 603, "u1");
    expect(client.getQueryData(["watchStatus", "movie", 603])).toBe("watchlist");
    expect(client.getQueryData(["rating", "u1", "movie", 603])).toBe(8);
    expect(client.getQueryData(["favorite", "u1", "movie", 603])).toBe(true);
    expect(client.getQueryData(["titleNote", "u1", "movie", 603])).toEqual(state.note);
  });

  it("one control reading again does not write over the others", async () => {
    const client = newClient();
    page(client);
    await screen.findByRole("button", { name: "Remove from watchlist" });
    await waitFor(() => expect(client.getQueryData(["listsForTitle", "u1", "movie", 603])).toBeDefined());

    // What a confirmed write leaves in another control's cache.
    client.setQueryData(["rating", "u1", "movie", 603], 10);
    m.getTitleState.mockResolvedValue({ ...state, status: "watched", rating: 8 });
    await client.invalidateQueries({ queryKey: ["watchStatus", "movie", 603] });

    expect(await screen.findByRole("button", { name: "Mark as unwatched" })).toBeInTheDocument();
    expect(m.getTitleState).toHaveBeenCalledTimes(2);
    expect(client.getQueryData(["rating", "u1", "movie", 603])).toBe(10);
  });

  it("coming back to the tab reads all five again with one server action", async () => {
    const client = newClient(); // staleTime 0: everything is stale, as after the app's 10 s
    page(client);
    await screen.findByRole("button", { name: "Remove from watchlist" });
    await screen.findByText("Watch with Sam");
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(m.getTitleState).toHaveBeenCalledTimes(1);

    // Marked Watched and the note rewritten elsewhere meanwhile.
    m.getTitleState.mockResolvedValue({ ...state, status: "watched", note: { body: "Newer, from the phone", updatedAt: "2026-12-21T08:30:00.250Z" } });
    focusManager.setFocused(false);
    focusManager.setFocused(true);

    expect(await screen.findByRole("button", { name: "Mark as unwatched" })).toBeInTheDocument();
    expect(await screen.findByText("Newer, from the phone")).toBeInTheDocument();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(m.getTitleState).toHaveBeenCalledTimes(2);
    focusManager.setFocused(undefined);
  });

  it("signed out: nothing is asked and nothing but the empty heart renders", () => {
    m.useCurrentUser.mockReturnValue({ user: null, isLoading: false, error: null });
    page(newClient());
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Add to favorites" })).toBeInTheDocument();
    expect(m.getTitleState).not.toHaveBeenCalled();
  });

  it("a signed-out answer is each control's own empty state, and no note is assumed", async () => {
    m.getTitleState.mockResolvedValue(null);
    const client = newClient();
    page(client);
    expect(await screen.findByRole("button", { name: "Add to watchlist" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Rate this title" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to favorites" })).toBeInTheDocument();
    await waitFor(() => expect(client.getQueryState(["titleNote", "u1", "movie", 603])?.status).toBe("error"));
    expect(screen.queryByText("Your note")).not.toBeInTheDocument();
  });
});
