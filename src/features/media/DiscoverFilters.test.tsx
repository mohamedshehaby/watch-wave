import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import DiscoverFilters, { nextDiscoverHref } from "@/features/media/DiscoverFilters";
import { useCurrentUser } from "@/hooks/useCurrentUser";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));

beforeEach(() => {
  vi.mocked(useCurrentUser).mockReturnValue({ user: null, isLoading: false, error: null } as never);
});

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

describe("nextDiscoverHref", () => {
  it("applies the patch, resets the page and keeps the other filters", () => {
    expect(
      nextDiscoverHref("movie", 28, { page: 3, sort: "popularity", year: 1999 }, { sort: "newest" }),
    ).toBe("/movies/genre/28?sort=newest&year=1999");
  });

  it("clears a filter when the patch sets it to undefined", () => {
    expect(
      nextDiscoverHref("movie", 28, { page: 1, sort: "newest", year: 1999 }, { year: undefined }),
    ).toBe("/movies/genre/28?sort=newest");
  });

  it("builds series hrefs, including the tv-only status filter", () => {
    expect(
      nextDiscoverHref("tv", 18, { page: 2, sort: "rating", minRating: 7 }, { status: "ended" }),
    ).toBe("/series/genre/18?sort=rating&rating=7&status=ended");
  });

  it("turns services on and off, resetting the page and keeping the other filters", () => {
    expect(nextDiscoverHref("tv", 18, { page: 3, sort: "rating", status: "ended" }, { services: "mine" })).toBe(
      "/series/genre/18?sort=rating&status=ended&services=mine",
    );
    expect(nextDiscoverHref("movie", 28, { page: 2, year: 1999, services: "mine" }, { services: undefined })).toBe(
      "/movies/genre/28?year=1999",
    );
  });

  it("returns the bare genre path when everything is back at its default", () => {
    expect(nextDiscoverHref("movie", 28, { page: 4, sort: "newest" }, { sort: "popularity" })).toBe(
      "/movies/genre/28",
    );
  });
});

describe("DiscoverFilters", () => {
  it("renders sort, year, rating and language for movies and no status filter", () => {
    const { container } = render(
      <DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, sort: "popularity" }} />,
    );
    for (const name of ["sort", "year", "rating", "lang"]) {
      expect(container.querySelector(`[data-filter="${name}"]`)).not.toBeNull();
    }
    expect(container.querySelector('[data-filter="status"]')).toBeNull();
  });

  it("renders the tv-only status filter for series", () => {
    const { container } = render(
      <DiscoverFilters mediaType="tv" genreId={18} query={{ page: 1, sort: "popularity" }} />,
    );
    expect(container.querySelector('[data-filter="status"]')).not.toBeNull();
  });

  it("hides Reset while nothing is filtered and links it to the bare genre path once something is", () => {
    const { rerender } = render(
      <DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, sort: "popularity" }} />,
    );
    expect(screen.queryByRole("link", { name: "Reset filters" })).toBeNull();

    rerender(
      <DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, sort: "newest" }} />,
    );
    expect(screen.getByRole("link", { name: "Reset filters" })).toHaveAttribute(
      "href",
      "/movies/genre/28",
    );
  });

  it("shows no Reset link for services alone: it does nothing for a signed-out visitor", () => {
    render(<DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, services: "mine" }} />);
    expect(screen.queryByRole("link", { name: "Reset filters" })).toBeNull();
  });

  it("adds nothing signed out, and the services switch at the end of the row with services", () => {
    const { container, rerender } = render(
      <DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, services: "mine" }} />,
    );
    expect(container.querySelector('[data-filter="services"]')).toBeNull();

    vi.mocked(useCurrentUser).mockReturnValue({
      user: { id: "u1", watchRegion: "GB", watchProviderIds: [8] },
      isLoading: false,
      error: null,
    } as never);
    rerender(<DiscoverFilters mediaType="movie" genreId={28} query={{ page: 1, sort: "newest", services: "mine" }} />);
    const row = container.firstElementChild!;
    expect(row.lastElementChild).toHaveAttribute("data-filter", "services");
    expect(screen.getByRole("switch", { name: "On my services" })).toBeChecked();
  });
});
