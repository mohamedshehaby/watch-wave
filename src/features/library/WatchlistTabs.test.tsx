import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
// explicit .tsx: watchlistTabs.ts collides with WatchlistTabs on case-insensitive filesystems
import WatchlistTabs from "./WatchlistTabs.tsx";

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

describe("WatchlistTabs", () => {
  it("renders one tab per entry with its count, the current one selected", () => {
    render(<WatchlistTabs tab="watched" counts={{ watchlist: 12, watched: 48 }} />);
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.getByRole("tab", { name: "Watchlist 12" })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tab", { name: "Watched 48" })).toHaveAttribute("aria-selected", "true");
  });
  it("shows just the label when a count is absent", () => {
    render(<WatchlistTabs tab="watchlist" counts={{}} />);
    expect(screen.getByRole("tab", { name: "Watched" })).toBeInTheDocument();
  });
  it("pushes the bare /watchlist URL for the default tab", () => {
    render(<WatchlistTabs tab="watched" counts={{ watchlist: 12, watched: 48 }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Watchlist 12" }));
    expect(push).toHaveBeenCalledWith("/watchlist");
  });
  it("pushes ?tab=watched", () => {
    render(<WatchlistTabs tab="watchlist" counts={{ watchlist: 12, watched: 48 }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Watched 48" }));
    expect(push).toHaveBeenCalledWith("/watchlist?tab=watched");
  });
});
