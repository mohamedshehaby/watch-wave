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
    // Signed out too: JustWatch supplies TMDB's watch data and asks to be credited wherever it is shown.
    expect(screen.getByText("Data by JustWatch")).toBeInTheDocument();
    expect(screen.queryByText(/^Country:/)).not.toBeInTheDocument();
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

  describe("signed in (personal)", () => {
    const empty: WatchProvidersData = { link: null, flatrate: [], rent: [], buy: [] };
    const some: WatchProvidersData = {
      link: "https://www.themoviedb.org/movie/1/watch?locale=GB",
      flatrate: [provider({ id: 8, name: "Netflix" })],
      rent: [],
      buy: [provider({ id: 2, name: "Apple TV", logoPath: "/apple.jpg" })],
    };

    it("names the saved country under the unchanged heading, with a Change link and the JustWatch credit", () => {
      render(<WatchProviders providers={some} personal={{ country: "United Kingdom", saved: true, yours: null }} />);
      expect(screen.getByRole("heading", { name: "Where to watch" })).toBeInTheDocument();
      expect(screen.getByText(/^Country: United Kingdom/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Change" })).toHaveAttribute("href", "/profiles#where-to-watch");
      expect(screen.getByText(/Data by JustWatch/)).toBeInTheDocument();
      expect(screen.queryByText("Yours")).not.toBeInTheDocument();
      expect(screen.queryByText("Not on your services.")).not.toBeInTheDocument();
    });

    it("offers to set a country when none is saved (US)", () => {
      render(<WatchProviders providers={some} personal={{ country: "United States", saved: false, yours: null }} />);
      expect(screen.getByText(/^Country: United States/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Set your country" })).toHaveAttribute("href", "/profiles#where-to-watch");
    });

    it("puts the user's matching services first, in a Yours row linking to TMDB", () => {
      render(
        <WatchProviders
          providers={some}
          personal={{ country: "United Kingdom", saved: true, yours: [provider({ id: 8, name: "Netflix" })] }}
        />,
      );
      const labels = screen.getAllByText(/^(Yours|Stream|Rent|Buy)$/).map((el) => el.textContent);
      expect(labels).toEqual(["Yours", "Stream", "Buy"]);
      expect(screen.getAllByRole("link", { name: "Netflix" })[0]).toHaveAttribute("href", some.link);
    });

    it("says so when the user has services and none carries the title", () => {
      render(<WatchProviders providers={some} personal={{ country: "United Kingdom", saved: true, yours: [] }} />);
      expect(screen.getByText("Not on your services.")).toBeInTheDocument();
      expect(screen.queryByText("Yours")).not.toBeInTheDocument();
    });

    it("keeps the heading and says there is no data when the saved country has none", () => {
      render(<WatchProviders providers={empty} personal={{ country: "Sweden", saved: true, yours: [] }} />);
      expect(screen.getByRole("heading", { name: "Where to watch" })).toBeInTheDocument();
      expect(screen.getByText(/^Country: Sweden/)).toBeInTheDocument();
      expect(screen.getByText("No streaming information for this country yet.")).toBeInTheDocument();
      expect(screen.queryByText("Not on your services.")).not.toBeInTheDocument();
    });

    it("shows a free or ad-supported service of theirs even when Stream/Rent/Buy are empty", () => {
      render(
        <WatchProviders
          providers={empty}
          personal={{ country: "Sweden", saved: true, yours: [provider({ id: 300, name: "Pluto TV" })] }}
        />,
      );
      expect(screen.getByText("Yours")).toBeInTheDocument();
      expect(screen.queryByText("No streaming information for this country yet.")).not.toBeInTheDocument();
    });

    it("renders nothing, as signed out, for US data that is empty when no country is saved", () => {
      const { container } = render(
        <WatchProviders providers={empty} personal={{ country: "United States", saved: false, yours: null }} />,
      );
      expect(container).toBeEmptyDOMElement();
    });
  });
});
