import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { getProviderRegions, getProviderCatalogue, headerValue } = vi.hoisted(() => ({
  getProviderRegions: vi.fn(),
  getProviderCatalogue: vi.fn(),
  headerValue: { country: null as string | null },
}));
vi.mock("@/lib/tmdb/providers", () => ({ getProviderRegions, getProviderCatalogue }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(headerValue.country ? { "x-vercel-ip-country": headerValue.country } : {}),
}));
vi.mock("@/features/profiles/WhereToWatchClear", () => ({ default: () => <button type="button">Clear</button> }));
vi.mock("@/features/profiles/WhereToWatchForm", () => ({
  default: (props: Record<string, unknown>) => <pre data-testid="form">{JSON.stringify(props)}</pre>,
}));

import WhereToWatchSettings, { WhereToWatchLoader } from "@/features/profiles/WhereToWatchSettings";

const user = (watchRegion: string | null, watchProviderIds: number[] = []) => ({ watchRegion, watchProviderIds });
const formProps = () => JSON.parse(screen.getByTestId("form").textContent!);

beforeEach(() => {
  vi.resetAllMocks();
  headerValue.country = null;
  getProviderRegions.mockResolvedValue(["US", "GB", "SE"]);
  getProviderCatalogue.mockResolvedValue([{ id: 8, name: "Netflix", logoPath: "/n.png", priority: 1 }]);
});

describe("WhereToWatchSettings", () => {
  it("puts the anchor heading outside the Suspense", () => {
    render(<WhereToWatchSettings user={user(null)} />);
    expect(screen.getByRole("heading", { level: 2, name: "Where you watch" })).toHaveAttribute("id", "where-to-watch");
  });
});

describe("WhereToWatchLoader", () => {
  it("names the countries on the server, sorted by name", async () => {
    render(await WhereToWatchLoader({ user: user(null) }));
    expect(formProps().regions).toEqual([
      { code: "SE", name: "Sweden" },
      { code: "GB", name: "United Kingdom" },
      { code: "US", name: "United States" },
    ]);
  });

  it("starts from the saved country and its services, and never looks at the request's country", async () => {
    headerValue.country = "SE";
    render(await WhereToWatchLoader({ user: user("GB", [8, 337]) }));
    expect(formProps()).toMatchObject({
      initialRegion: "GB",
      suggested: false,
      savedIds: [8, 337],
      initialCatalogue: [{ id: 8, name: "Netflix", logoPath: "/n.png" }],
    });
    expect(getProviderCatalogue).toHaveBeenCalledWith("GB");
  });

  it("pre-fills a country TMDB lists from the request's country, as a suggestion", async () => {
    headerValue.country = "se";
    render(await WhereToWatchLoader({ user: user(null) }));
    expect(formProps()).toMatchObject({ initialRegion: "SE", suggested: true, savedIds: [] });
  });

  it("starts empty without a header, or for a country TMDB has no data for", async () => {
    render(await WhereToWatchLoader({ user: user(null) }));
    expect(formProps()).toMatchObject({ initialRegion: null, suggested: false, initialCatalogue: [] });
    expect(getProviderCatalogue).not.toHaveBeenCalled();

    headerValue.country = "ZZ";
    render(await WhereToWatchLoader({ user: user(null) }));
    expect(screen.getAllByTestId("form").map((el) => JSON.parse(el.textContent!).initialRegion)).toEqual([null, null]);
  });

  it("says so instead of vanishing when TMDB fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getProviderRegions.mockRejectedValue(new Error("tmdb down"));
    render(await WhereToWatchLoader({ user: user("GB", [8]) }));
    expect(screen.getByText("Couldn't load streaming services. Try again later.")).toBeInTheDocument();
    expect(screen.queryByTestId("form")).not.toBeInTheDocument();
  });

  it("keeps Clear and a summary reachable when TMDB fails and something is saved", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getProviderRegions.mockRejectedValue(new Error("tmdb down"));
    render(await WhereToWatchLoader({ user: user("GB", [8, 337]) }));
    expect(screen.getByText("Couldn't load streaming services. Try again later.")).toBeInTheDocument();
    expect(screen.getByText("Saved: GB, 2 services")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
  });

  it("offers no Clear when TMDB fails and nothing is saved", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getProviderRegions.mockRejectedValue(new Error("tmdb down"));
    render(await WhereToWatchLoader({ user: user(null) }));
    expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
  });
});
