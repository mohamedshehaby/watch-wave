import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SearchTabs from "@/features/search/SearchTabs";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams("q=matrix"),
}));

// jsdom has no ResizeObserver; HeroUI's Tabs.ListContainer uses one
// internally (scroll-shadow overflow handling) even when nothing overflows.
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

describe("SearchTabs", () => {
  it("renders one tab per kind, labelled with a per-page count", () => {
    render(<SearchTabs query="matrix" counts={{ movie: 4, tv: 1, person: 2 }} activeTab="movie" />);
    expect(screen.getByRole("tab", { name: "Movies (4 on this page)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Series (1 on this page)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "People (2 on this page)" })).toBeInTheDocument();
  });

  it("marks the active tab as selected and no other tab", () => {
    render(<SearchTabs query="matrix" counts={{ movie: 4, tv: 1, person: 2 }} activeTab="person" />);
    expect(screen.getByRole("tab", { name: "People (2 on this page)" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Movies (4 on this page)" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("shows a zero-count tab rather than hiding it", () => {
    render(<SearchTabs query="matrix" counts={{ movie: 0, tv: 0, person: 5 }} activeTab="person" />);
    expect(screen.getByRole("tab", { name: "Movies (0 on this page)" })).toBeInTheDocument();
  });
});
