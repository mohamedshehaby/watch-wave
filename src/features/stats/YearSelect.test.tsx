import React from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import YearSelect from "@/features/stats/YearSelect";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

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

describe("YearSelect", () => {
  it.each([
    ["all", "All time"],
    ["2025", "2025"],
  ])("shows the selected period %s in a select labelled Year", (value, shown) => {
    const { container } = render(<YearSelect value={value} years={[2026, 2025]} currentYear={2026} />);
    expect(screen.getByText("Year")).toBeTruthy();
    expect(container.querySelector('[data-slot="select-value"]')?.textContent).toBe(shown);
  });
});
