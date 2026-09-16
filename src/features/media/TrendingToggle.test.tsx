import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import TrendingToggle from "@/features/media/TrendingToggle";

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

describe("TrendingToggle", () => {
  it("renders a tab per type and per window, with the current ones selected", () => {
    render(<TrendingToggle type="tv" window="week" />);
    for (const name of ["Movies", "Series", "People", "Today", "This week"]) {
      expect(screen.getByRole("tab", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("tab", { name: "Series" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "This week" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Movies" })).toHaveAttribute("aria-selected", "false");
  });

  it("pushes a trending URL that keeps the window when the type changes", () => {
    render(<TrendingToggle type="movie" window="week" />);
    fireEvent.click(screen.getByRole("tab", { name: "People" }));
    expect(push).toHaveBeenCalledWith("/trending?type=person&window=week");
  });

  it("pushes a trending URL that keeps the type when the window changes", () => {
    render(<TrendingToggle type="person" window="day" />);
    fireEvent.click(screen.getByRole("tab", { name: "This week" }));
    expect(push).toHaveBeenCalledWith("/trending?type=person&window=week");
  });
});
