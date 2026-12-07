import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const m = vi.hoisted(() => ({ user: vi.fn(), page: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/actions/notes", () => ({ getNotesPage: m.page }));
vi.mock("@/components/Pagination", () => ({ default: ({ total }: { total: number }) => <nav>{`${total} pages`}</nav> }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  useRouter: () => ({ push: m.push }),
}));

import NotesView from "@/features/notes/NotesView";

const row = {
  mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/p.jpg",
  body: "line one\n<i>two</i>", updatedAt: new Date("2026-12-07T23:30:00.000Z"),
};
const show = async (props: { q?: string; page?: number } = {}) => render(await NotesView({ q: "", page: 1, ...props }));

beforeEach(() => {
  m.user.mockResolvedValue({ id: "u1" });
  m.page.mockResolvedValue({ items: [row, { ...row, mediaType: "tv", tmdbId: 1399, title: "GoT" }], total: 2, pageSize: 20 });
});

describe("NotesView", () => {
  it("redirects to /auth signed out, before any read", async () => {
    m.user.mockResolvedValue(null);
    await expect(show()).rejects.toThrow("redirect /auth");
    expect(m.page).not.toHaveBeenCalled();
  });

  it("lists notes as text with a link to the title and the UTC edit date", async () => {
    const { container } = await show();
    expect(screen.getByRole("link", { name: "The Matrix" })).toHaveAttribute("href", "/movies/603");
    expect(screen.getByRole("link", { name: "GoT" })).toHaveAttribute("href", "/series/1399");
    expect(screen.getAllByText("December 7, 2026")).toHaveLength(2);
    expect(container.querySelector("li p")?.textContent).toBe("line one\n<i>two</i>");
    expect(container.querySelector("i")).toBeNull();
    expect(screen.queryByText(/pages$/)).toBeNull();
  });

  it("offers the rest of a long note", async () => {
    m.page.mockResolvedValue({ items: [{ ...row, body: "a".repeat(1000) }], total: 1, pageSize: 20 });
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Read more" }));
    expect(screen.getByText("a".repeat(1000))).toBeInTheDocument();
  });

  it("has an empty state without a search box, and a no-match state with one", async () => {
    m.page.mockResolvedValue({ items: [], total: 0, pageSize: 20 });
    const { unmount } = await show();
    expect(screen.getByText(/^No notes yet\./)).toBeInTheDocument();
    expect(screen.queryByRole("search")).toBeNull();
    unmount();
    await show({ q: "zzz" });
    expect(screen.getByText("No notes match “zzz”.")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search your notes" })).toHaveValue("zzz");
  });

  it("redirects a page past the end to the last one, keeping the search", async () => {
    m.page.mockResolvedValue({ items: [], total: 41, pageSize: 20 });
    await expect(show({ q: "a b", page: 9 })).rejects.toThrow("redirect /notes?q=a%20b&page=3");
  });

  it("searches from page 1, and clearing an applied search goes back to every note", async () => {
    await show({ q: "old", page: 1 });
    const input = screen.getByRole("searchbox", { name: "Search your notes" });
    fireEvent.change(input, { target: { value: " 100% " } });
    fireEvent.submit(screen.getByRole("search"));
    expect(m.push).toHaveBeenLastCalledWith("/notes?q=100%25");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(m.push).toHaveBeenLastCalledWith("/notes");
  });
});
