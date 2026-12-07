import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LibraryToolbar from "@/features/library/LibraryToolbar";
import { libraryHref } from "@/features/library/libraryHref";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const watchlist = { page: "watchlist", tab: "watchlist", services: "mine" } as const;
const rated = { page: "watchlist", tab: "rated" } as const;
const favorites = { page: "favorites" } as const;
const input = () => screen.getByRole("searchbox", { name: "Search titles" });
const submit = (value: string) => {
  fireEvent.change(input(), { target: { value } });
  expect(push).not.toHaveBeenCalled(); // never per keystroke
  fireEvent.submit(input().closest("form")!);
};
/** React Aria's Select keeps a hidden native select in step, which jsdom can drive without the popover. */
const select = (filter: string) => document.querySelector<HTMLSelectElement>(`[data-filter="${filter}"] select`)!;

beforeEach(() => push.mockClear());

describe("libraryHref", () => {
  it("builds each page's URL in a fixed order and drops what is unset", () => {
    const find = { q: "a&b", type: "tv", sort: "title" } as const;
    expect(libraryHref(watchlist, find, 2)).toBe("/watchlist?services=mine&q=a%26b&type=tv&sort=title&page=2");
    expect(libraryHref(rated, { sort: "rating-asc" })).toBe("/watchlist?tab=rated&sort=rating-asc");
    expect(libraryHref(favorites, find)).toBe("/favorites?q=a%26b&type=tv&sort=title");
    expect(libraryHref({ page: "list", id: "x" }, { q: "a" }, 3)).toBe("/lists/x?q=a&page=3");
    expect([watchlist, favorites, { page: "list", id: "x" } as const].map((t) => libraryHref(t, {}))).toEqual([
      "/watchlist?services=mine", "/favorites", "/lists/x",
    ]);
  });
});

describe("LibraryToolbar", () => {
  it("searches on submit only, trimmed, keeping the other params", () => {
    render(<LibraryToolbar target={watchlist} find={{ type: "tv" }} matches={4} />);
    submit("  dune ");
    expect(push).toHaveBeenCalledExactlyOnceWith("/watchlist?services=mine&q=dune&type=tv");
  });

  it("the clear button removes the search at once; an emptied box does on submit", () => {
    render(<LibraryToolbar target={favorites} find={{ q: "dune", sort: "title" }} matches={1} />);
    expect(input()).toHaveValue("dune");
    submit("");
    expect(push).toHaveBeenLastCalledWith("/favorites?sort=title");
    fireEvent.change(input(), { target: { value: "dune 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input()).toHaveValue("");
    expect(push).toHaveBeenCalledTimes(2);
    expect(push).toHaveBeenLastCalledWith("/favorites?sort=title");
  });

  it("follows a search that changed elsewhere (Back, Reset)", () => {
    const { rerender } = render(<LibraryToolbar target={favorites} find={{ q: "dune" }} matches={1} />);
    rerender(<LibraryToolbar target={favorites} find={{}} matches={9} />);
    expect(input()).toHaveValue("");
  });

  it("type and sort go to the URL; their defaults leave it", () => {
    const { rerender } = render(<LibraryToolbar target={favorites} find={{ q: "a" }} matches={2} />);
    fireEvent.change(select("type"), { target: { value: "movie" } });
    expect(push).toHaveBeenLastCalledWith("/favorites?q=a&type=movie");
    fireEvent.change(select("sort"), { target: { value: "title" } });
    expect(push).toHaveBeenLastCalledWith("/favorites?q=a&sort=title");
    rerender(<LibraryToolbar target={favorites} find={{ type: "movie", sort: "title" }} matches={2} />);
    fireEvent.change(select("type"), { target: { value: "any" } });
    expect(push).toHaveBeenLastCalledWith("/favorites?sort=title");
    fireEvent.change(select("sort"), { target: { value: "added" } });
    expect(push).toHaveBeenLastCalledWith("/favorites?type=movie");
  });

  it("offers the rating sorts on the Rated tab only", () => {
    const values = () => Array.from(select("sort").options).map((o) => o.value).filter(Boolean);
    const { unmount } = render(<LibraryToolbar target={rated} find={{}} matches={2} />);
    expect(values()).toEqual(["added", "oldest", "title", "rating", "rating-asc"]);
    unmount();
    render(<LibraryToolbar target={watchlist} find={{}} matches={2} />);
    expect(values()).toEqual(["added", "oldest", "title"]);
  });

  it.each([
    [{ q: "a" }, 1, "1 title matches."],
    [{ type: "tv" as const }, 12, "12 titles match."],
    [{ q: "a" }, 0, "No titles match."],
    [{ sort: "title" as const }, 12, ""],
    [{}, 12, ""],
    [{ q: "a" }, undefined, ""],
  ])("announces %o with %s matches", (find, matches, text) => {
    render(<LibraryToolbar target={watchlist} find={find} matches={matches} />);
    expect(screen.getByRole("status")).toHaveTextContent(text || /^$/);
    const reset = screen.queryByRole("link", { name: "Reset filters" });
    if (Object.keys(find).length) expect(reset).toHaveAttribute("href", "/watchlist?services=mine");
    else expect(reset).toBeNull();
  });
});
