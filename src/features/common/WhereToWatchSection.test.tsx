import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WatchProvider } from "@/lib/types";

const { useCurrentUser, getWhereToWatch, getPersonalWhereToWatch } = vi.hoisted(() => ({
  useCurrentUser: vi.fn(),
  getWhereToWatch: vi.fn(),
  getPersonalWhereToWatch: vi.fn(),
}));

vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser }));
vi.mock("@/lib/actions/watchPrefs", () => ({ getPersonalWhereToWatch }));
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
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>{await WhereToWatchSection({ mediaType: "movie", tmdbId: 634649 })}</QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  getWhereToWatch.mockResolvedValue({ providers, yours: null });
  useCurrentUser.mockReturnValue({ user: null });
});

describe("WhereToWatchSection", () => {
  it("the server always renders the signed-out section: US, no prefs, no personal line, the JustWatch credit", async () => {
    await renderSection();
    expect(getWhereToWatch).toHaveBeenCalledWith("movie", 634649, null);
    expect(screen.getByRole("heading", { name: "Where to watch" })).toBeInTheDocument();
    expect(screen.queryByText(/Country:/)).not.toBeInTheDocument();
    expect(screen.getByText("Data by JustWatch")).toBeInTheDocument();
  });

  it("signed out: the browser asks for nothing", async () => {
    await renderSection();
    expect(getPersonalWhereToWatch).not.toHaveBeenCalled();
  });

  it("signed in without a country: the US data, offering to set one", async () => {
    useCurrentUser.mockReturnValue({ user: user(null, [8]) });
    getPersonalWhereToWatch.mockResolvedValue({ providers, country: "United States", saved: false, yours: null });
    await renderSection();
    expect(await screen.findByText(/^Country: United States/)).toBeInTheDocument();
    expect(getPersonalWhereToWatch).toHaveBeenCalledWith("movie", 634649, "en");
    expect(screen.getByRole("link", { name: "Set your country" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "Where to watch" })).toHaveLength(1);
  });

  it("signed in with a country and services: that country and the Yours row", async () => {
    useCurrentUser.mockReturnValue({ user: user("GB", [8]) });
    getPersonalWhereToWatch.mockResolvedValue({ providers, country: "United Kingdom", saved: true, yours: [netflix] });
    await renderSection();
    expect(await screen.findByText(/^Country: United Kingdom/)).toBeInTheDocument();
    expect(screen.getByText("Yours")).toBeInTheDocument();
  });

  it("a saved country with no data says so even when the signed-out section is empty", async () => {
    getWhereToWatch.mockResolvedValue({ providers: { link: null, flatrate: [], rent: [], buy: [] }, yours: null });
    useCurrentUser.mockReturnValue({ user: user("GB") });
    getPersonalWhereToWatch.mockResolvedValue({
      providers: { link: null, flatrate: [], rent: [], buy: [] }, country: "United Kingdom", saved: true, yours: null,
    });
    await renderSection();
    expect(await screen.findByText("No streaming information for this country yet.")).toBeInTheDocument();
  });

  it.each([
    ["fails", () => getPersonalWhereToWatch.mockRejectedValue(new Error("db down"))],
    ["answers signed out", () => getPersonalWhereToWatch.mockResolvedValue(null)],
  ])("a personal read that %s keeps the signed-out section", async (_name, arrange) => {
    useCurrentUser.mockReturnValue({ user: user("GB", [8]) });
    arrange();
    await renderSection();
    await waitFor(() => expect(getPersonalWhereToWatch).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: "Where to watch" })).toBeInTheDocument();
    expect(screen.queryByText(/Country:/)).not.toBeInTheDocument();
  });

  it("a failed TMDB read warns and renders nothing signed out", async () => {
    getWhereToWatch.mockRejectedValue(new Error("tmdb down"));
    const { container } = await renderSection();
    expect(console.warn).toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
