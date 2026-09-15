import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Pagination from "@/components/Pagination";

const push = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(search),
}));

// jsdom has no ResizeObserver; HeroUI mounts one for overflow handling.
beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  }
});

function clickNext() {
  fireEvent.click(screen.getByRole("button", { name: /next page button/i }));
}

describe("Pagination", () => {
  it("keeps every other query param when moving to the next page", () => {
    search = "sort=newest&lang=ja";
    render(<Pagination total={10} />);
    clickNext();
    expect(push).toHaveBeenCalledWith("?sort=newest&lang=ja&page=2", { scroll: true });
  });

  it("replaces the existing page param instead of appending a second one", () => {
    search = "page=2&sort=newest";
    render(<Pagination total={10} />);
    clickNext();
    const [url] = push.mock.calls[0];
    expect(new URLSearchParams(String(url).slice(1)).getAll("page")).toEqual(["3"]);
    expect(String(url)).toContain("sort=newest");
  });

  it("reads the current page from the URL, not from internal state", () => {
    search = "page=4";
    render(<Pagination total={10} />);
    expect(screen.getByRole("button", { name: "pagination item 4 active" })).toBeInTheDocument();
  });

  it("treats a missing or unusable page param as page 1", () => {
    search = "sort=newest";
    render(<Pagination total={10} />);
    expect(screen.getByRole("button", { name: "pagination item 1 active" })).toBeInTheDocument();
  });

  it("loops from the last page back to page 1 via next", () => {
    search = "page=10";
    render(<Pagination total={10} />);
    clickNext();
    expect(push).toHaveBeenCalledWith("?page=1", { scroll: true });
  });
});
