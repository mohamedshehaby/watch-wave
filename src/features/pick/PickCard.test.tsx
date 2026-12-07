import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PickCard from "@/features/pick/PickCard";
import type { PickTitle } from "@/lib/pick";

vi.mock("@/features/library/StatusControls", () => ({
  default: (p: { tmdbId: number; initialStatus: string }) => <div data-testid="status">{`${p.tmdbId} ${p.initialStatus}`}</div>,
}));
vi.mock("@/features/favorites/FavoriteButton", () => ({ default: () => null }));

const title = (id: number, over: Partial<PickTitle> = {}): PickTitle => ({
  mediaType: "movie", id, title: `Title ${id}`, overview: "Plot", posterPath: "/p.jpg", backdropPath: null,
  rating: 7.25, genres: ["Drama", "Crime"], year: "2020", runtime: 100, yours: null, ...over,
});
let client: QueryClient;
const ui = (titles: PickTitle[]) => (
  <QueryClientProvider client={client}>
    <PickCard titles={titles} empty={<p>Nothing here</p>} />
  </QueryClientProvider>
);
const shown = () => screen.getByRole("heading", { level: 2 }).textContent;
const another = () => screen.getByRole("button", { name: "Pick another" });

beforeEach(() => {
  client = new QueryClient();
});

describe("PickCard", () => {
  it("shows the first title's facts, services, details link and status controls", () => {
    render(ui([title(1, { yours: [{ id: 8, name: "Netflix", logoPath: null, priority: 1 }] }), title(2)]));
    expect(shown()).toBe("Title 1");
    expect(screen.getByText("Movie · 2020 · 1h 40m")).toBeInTheDocument();
    expect(screen.getByText("Drama, Crime")).toBeInTheDocument();
    expect(screen.getByText("Plot")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "On your services: Netflix" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View details" })).toHaveAttribute("href", "/movies/1");
    expect(screen.getByTestId("status")).toHaveTextContent("1 watchlist");
  });

  it("leaves out an unknown runtime and rating; a series' runtime is per episode", () => {
    const { unmount } = render(ui([title(1, { runtime: null, rating: 0 })]));
    expect(screen.getByText("Movie · 2020")).toBeInTheDocument();
    expect(screen.queryByText("0.0")).toBeNull();
    unmount();
    render(ui([title(2, { mediaType: "tv", runtime: 45 })]));
    expect(screen.getByText("Series · 2020 · About 45m an episode")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View details" })).toHaveAttribute("href", "/series/2");
  });

  it("picks another: keeps focus on the button and announces only then", async () => {
    const { container } = render(ui([title(1), title(2)]));
    const live = container.querySelector('[aria-live="polite"]')!;
    expect(live).toBeEmptyDOMElement();
    await userEvent.click(another());
    expect(shown()).toBe("Title 2");
    expect(another()).toHaveFocus();
    expect(live).toHaveTextContent("Title 2, Movie, 2020, 1h 40m");
  });

  it("with one match the button is aria-disabled, still focusable, and does nothing", async () => {
    render(ui([title(1)]));
    expect(another()).toHaveAttribute("aria-disabled", "true");
    expect(another()).not.toBeDisabled();
    another().focus();
    await userEvent.keyboard("{Enter}");
    expect(shown()).toBe("Title 1");
    expect(screen.getByText("No other title matches.")).toBeInTheDocument();
  });

  it("keeps the title on screen when a refresh drops it, even as the last match", async () => {
    const { rerender } = render(ui([title(1), title(2)]));
    rerender(ui([title(2)]));
    expect(shown()).toBe("Title 1");
    rerender(ui([]));
    expect(shown()).toBe("Title 1");
    rerender(ui([title(2)]));
    await userEvent.click(another());
    expect(shown()).toBe("Title 2");
  });

  it("comes back to the same title for the same shuffle, and starts over for a new one", async () => {
    const titles = [title(1), title(2), title(3)];
    const first = render(ui(titles));
    await userEvent.click(another());
    first.unmount();
    const back = render(ui(titles));
    expect(shown()).toBe("Title 2");
    await userEvent.click(another());
    expect(shown()).toBe("Title 3");
    back.unmount();
    render(ui([title(1), title(3), title(2)]));
    expect(shown()).toBe("Title 1");
  });

  it("shows the empty state when there is nothing to pick", () => {
    render(ui([]));
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
