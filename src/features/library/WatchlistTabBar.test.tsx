import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import WatchlistTabBar from "./WatchlistTabBar";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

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
beforeEach(() => push.mockClear());

describe("WatchlistTabBar", () => {
  it("renders one tab per entry with its count, the current one selected", () => {
    render(<WatchlistTabBar tab="watched" counts={{ watchlist: 12, watched: 48 }} />);
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByRole("tab", { name: "Watchlist 12" })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tab", { name: "Watched 48" })).toHaveAttribute("aria-selected", "true");
  });
  it("shows just the label when a count is absent", () => {
    render(<WatchlistTabBar tab="watchlist" counts={{}} />);
    expect(screen.getByRole("tab", { name: "Watched" })).toBeInTheDocument();
  });
  it("pushes the bare /watchlist URL for the default tab", () => {
    render(<WatchlistTabBar tab="watched" counts={{ watchlist: 12, watched: 48 }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Watchlist 12" }));
    expect(push).toHaveBeenCalledWith("/watchlist");
  });
  it("offers a Rated tab that pushes /watchlist?tab=rated", () => {
    render(<WatchlistTabBar tab="watchlist" counts={{ watchlist: 12, watched: 48, rated: 7 }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Rated 7" }));
    expect(push).toHaveBeenCalledWith("/watchlist?tab=rated");
  });
  it("pushes ?tab=watched", () => {
    render(<WatchlistTabBar tab="watchlist" counts={{ watchlist: 12, watched: 48 }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Watched 48" }));
    expect(push).toHaveBeenCalledWith("/watchlist?tab=watched");
  });
});
