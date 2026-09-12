import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import WatchProviders from "@/features/common/WatchProviders";
import type { WatchProvider, WatchProviders as WatchProvidersData } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const provider = (over: Partial<WatchProvider> = {}): WatchProvider => ({
  id: 8, name: "Netflix", logoPath: "/netflix.jpg", priority: 1, ...over,
});

describe("WatchProviders", () => {
  it("renders nothing when every list is empty", () => {
    const empty: WatchProvidersData = { link: null, flatrate: [], rent: [], buy: [] };
    const { container } = render(<WatchProviders providers={empty} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a heading and one link per non-empty row, wrapping that row's logos", () => {
    render(
      <WatchProviders
        providers={{
          link: "https://www.themoviedb.org/movie/969681/watch",
          flatrate: [provider({ id: 8, name: "Netflix" })],
          rent: [provider({ id: 2, name: "Apple TV", logoPath: "/apple.jpg" })],
          buy: [],
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Where to watch" })).toBeInTheDocument();
    expect(screen.getByText("Stream")).toBeInTheDocument();
    expect(screen.getByText("Rent")).toBeInTheDocument();
    expect(screen.queryByText("Buy")).not.toBeInTheDocument();

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "https://www.themoviedb.org/movie/969681/watch");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link).toHaveAttribute("target", "_blank");
    }
    expect(screen.getByRole("img", { name: "Netflix" })).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/w92/netflix.jpg",
    );
  });

  it("renders logos without a link wrapper when the region has no link", () => {
    render(
      <WatchProviders providers={{ link: null, flatrate: [provider({})], rent: [], buy: [] }} />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Netflix" })).toBeInTheDocument();
  });
});
