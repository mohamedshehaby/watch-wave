import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SharedListView from "@/features/lists/SharedListView";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
const getSharedList = vi.fn();
const getSharedListPage = vi.fn();
vi.mock("@/lib/queries/sharedList", () => ({
  getSharedList: (...a: unknown[]) => getSharedList(...a),
  getSharedListPage: (...a: unknown[]) => getSharedListPage(...a),
}));
const getDetailsSettled = vi.fn();
vi.mock("@/lib/tmdb/details", () => ({ getDetailsSettled: (...a: unknown[]) => getDetailsSettled(...a) }));
// Records every prop it gets, so a library control (heart, rating badge) would show up here.
vi.mock("@/features/media/MediaCard", () => ({
  default: (props: { media: { title: string } }) => <div data-testid="card">{JSON.stringify(Object.keys(props))}</div>,
}));
vi.mock("@/components/Pagination", () => ({
  default: ({ total }: { total: number }) => <div data-testid="pagination">{total}</div>,
}));

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const LIST = "cjld2cjxh0000qzrmn831i7rn";
const row = (tmdbId: number) => ({ mediaType: "movie", tmdbId });
const detail = (tmdbId: number) => ({ row: row(tmdbId), media: { id: tmdbId, mediaType: "movie", title: `T${tmdbId}` } });

function shared(total: number, rows = [row(1), row(2)], ownListId: string | null = null) {
  getSharedList.mockResolvedValue({ name: "Weekend picks", total, posterPath: null });
  getSharedListPage.mockResolvedValue({ items: rows, ownListId });
  getDetailsSettled.mockResolvedValue(rows.map((r) => detail(r.tmdbId)));
}

afterEach(() => vi.clearAllMocks());

describe("SharedListView", () => {
  it("is a 404 for a malformed, unknown or revoked token, before reading any titles", async () => {
    getSharedList.mockResolvedValue(null);
    await expect(SharedListView({ token: "x", page: 1 })).rejects.toThrow("NOT_FOUND");
    expect(getSharedListPage).not.toHaveBeenCalled();
  });

  it("redirects a page past the end to the last page", async () => {
    shared(45);
    await expect(SharedListView({ token: TOKEN, page: 9 })).rejects.toThrow(`REDIRECT:/l/${TOKEN}?page=3`);
    expect(getSharedListPage).not.toHaveBeenCalled();
  });

  it("shows the name as h1, the size, and plain cards with no library controls", async () => {
    shared(2);
    render(await SharedListView({ token: TOKEN, page: 1 }));
    expect(getSharedListPage).toHaveBeenCalledWith(TOKEN, 1);
    expect(screen.getByRole("heading", { level: 1, name: "Weekend picks" })).toBeInTheDocument();
    expect(screen.getByText("2 titles · A list on Watch Wave")).toBeInTheDocument();
    const cards = screen.getAllByTestId("card");
    expect(cards).toHaveLength(2);
    // seenMark is the opt-out (false): a public page never shows the viewer's own marks.
    for (const card of cards) expect(card).toHaveTextContent('["media","seenMark"]');
    expect(screen.queryByTestId("pagination")).not.toBeInTheDocument();
  });

  it("shows no owner link or list id to a visitor who does not own the list", async () => {
    shared(2);
    const { container } = render(await SharedListView({ token: TOKEN, page: 1 }));
    expect(screen.queryByText(/You are sharing this list/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.innerHTML).not.toContain("/lists/");
  });

  it("gives the signed-in owner an Edit list link back to the private page", async () => {
    shared(2, [row(1)], LIST);
    render(await SharedListView({ token: TOKEN, page: 1 }));
    expect(screen.getByText(/^You are sharing this list\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit list" })).toHaveAttribute("href", `/lists/${LIST}`);
  });

  it("paginates past 20 titles and says 1 title for one", async () => {
    shared(45, [row(1)]);
    render(await SharedListView({ token: TOKEN, page: 2 }));
    expect(screen.getByTestId("pagination")).toHaveTextContent("3");
    getSharedList.mockResolvedValue({ name: "Solo", total: 1, posterPath: null });
    render(await SharedListView({ token: TOKEN, page: 1 }));
    expect(screen.getByText("1 title · A list on Watch Wave")).toBeInTheDocument();
  });

  it("shows an empty state for an empty list", async () => {
    shared(0, []);
    render(await SharedListView({ token: TOKEN, page: 1 }));
    expect(screen.getByText("This list is empty.")).toBeInTheDocument();
    expect(screen.queryByTestId("card")).not.toBeInTheDocument();
  });

  it("says so when no title could be loaded from TMDB", async () => {
    shared(2);
    getDetailsSettled.mockResolvedValue([]);
    render(await SharedListView({ token: TOKEN, page: 1 }));
    expect(screen.getByText("Could not load these titles right now.")).toBeInTheDocument();
  });
});
