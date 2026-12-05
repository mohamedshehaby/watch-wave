import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { WatchProvider } from "@/lib/types";

const { getCurrentUser, getWhereToWatch } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getWhereToWatch: vi.fn(),
}));

vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser }));
vi.mock("@/lib/tmdb/providers", () => ({ PROVIDER_REGION: "US", getWhereToWatch }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

import WhereToWatchSection from "@/features/common/WhereToWatchSection";

const netflix: WatchProvider = { id: 8, name: "Netflix", logoPath: "/n.jpg", priority: 1 };
const providers = { link: "https://www.themoviedb.org/movie/1/watch", flatrate: [netflix], rent: [], buy: [] };
const user = (watchRegion: string | null, watchProviderIds: number[] = []) => ({ id: "u1", watchRegion, watchProviderIds });

async function renderSection() {
  return render(await WhereToWatchSection({ mediaType: "movie", id: "634649" }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  getWhereToWatch.mockResolvedValue({ providers, yours: null });
});

describe("WhereToWatchSection", () => {
  it("signed out: reads US with no prefs and shows no personal line, only the JustWatch credit", async () => {
    getCurrentUser.mockResolvedValue(null);
    await renderSection();
    expect(getWhereToWatch).toHaveBeenCalledWith("movie", "634649", null);
    expect(screen.getByRole("heading", { name: "Where to watch" })).toBeInTheDocument();
    expect(screen.queryByText(/Country:/)).not.toBeInTheDocument();
    expect(screen.getByText("Data by JustWatch")).toBeInTheDocument();
  });

  it("signed in without a country: the US data, offering to set one", async () => {
    getCurrentUser.mockResolvedValue(user(null, [8]));
    await renderSection();
    expect(getWhereToWatch).toHaveBeenCalledWith("movie", "634649", null);
    expect(screen.getByText(/^Country: United States/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set your country" })).toBeInTheDocument();
  });

  it("signed in with a country and services: that country and the Yours row", async () => {
    getCurrentUser.mockResolvedValue(user("GB", [8]));
    getWhereToWatch.mockResolvedValue({ providers, yours: [netflix] });
    await renderSection();
    expect(getWhereToWatch).toHaveBeenCalledWith("movie", "634649", { region: "GB", providerIds: [8] });
    expect(screen.getByText(/^Country: United Kingdom/)).toBeInTheDocument();
    expect(screen.getByText("Yours")).toBeInTheDocument();
  });

  it("a failed preferences read warns and falls back to the signed-out section", async () => {
    getCurrentUser.mockRejectedValue(new Error("db down"));
    await renderSection();
    expect(console.warn).toHaveBeenCalled();
    expect(getWhereToWatch).toHaveBeenCalledWith("movie", "634649", null);
    expect(screen.getByRole("heading", { name: "Where to watch" })).toBeInTheDocument();
    expect(screen.queryByText(/Country:/)).not.toBeInTheDocument();
  });

  it.each([null, user("GB", [8])])("a failed TMDB read warns and renders nothing (user %j)", async (viewer) => {
    getCurrentUser.mockResolvedValue(viewer);
    getWhereToWatch.mockRejectedValue(new Error("tmdb down"));
    const { container } = await renderSection();
    expect(console.warn).toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
