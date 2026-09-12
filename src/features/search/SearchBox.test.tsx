import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SearchBox from "@/features/search/SearchBox";

const push = vi.fn();
let params = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => params,
}));

describe("SearchBox", () => {
  it("navigates to the search route on Enter (form submit), trimmed", () => {
    params = new URLSearchParams();
    render(<SearchBox id="search-test-1" />);
    const input = screen.getByRole("searchbox", { name: "Search movies, series and people" });
    fireEvent.change(input, { target: { value: "  matrix  " } });
    fireEvent.submit(input.closest("form")!);
    expect(push).toHaveBeenCalledWith("/search?q=matrix");
  });

  it("navigates when the search icon button is clicked", () => {
    params = new URLSearchParams();
    render(<SearchBox id="search-test-2" />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "dune" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(push).toHaveBeenCalledWith("/search?q=dune");
  });

  it("ignores an empty or whitespace-only query", () => {
    params = new URLSearchParams();
    render(<SearchBox id="search-test-3" />);
    const form = screen.getByRole("searchbox").closest("form")!;
    fireEvent.submit(form);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "   " } });
    fireEvent.submit(form);
    expect(push).not.toHaveBeenCalled();
  });

  it("prefills its value from the current ?q=", () => {
    params = new URLSearchParams("q=inception");
    render(<SearchBox id="search-test-4" />);
    expect(screen.getByRole("searchbox")).toHaveValue("inception");
  });
});
