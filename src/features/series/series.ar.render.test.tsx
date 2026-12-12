import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

// The setup file renders English; this file renders the same components with the Arabic messages,
// so a string that bypasses next-intl (or a key missing in Arabic) fails here.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" }),
  };
});
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
const prefs = vi.hoisted(() => ({ hideSpoilers: false }));
vi.mock("@/hooks/usePreferences", () => ({ usePreferences: () => prefs }));
vi.mock("@/features/series/useEpisodeWatches", () => ({
  useEpisodeWatches: () => ({
    ready: true,
    watched: new Set(["1:1"]),
    isPending: false,
    setEpisode: vi.fn(),
    setSeason: vi.fn(),
  }),
}));

import EpisodeCard from "@/features/series/EpisodeCard";
import EpisodeList from "@/features/series/EpisodeList";
import EpisodeSpoilerGate from "@/features/series/EpisodeSpoilerGate";
import EpisodeWatchToggle from "@/features/series/EpisodeWatchToggle";
import SeasonPicker from "@/features/series/SeasonPicker";
import SeasonProgress from "@/features/series/SeasonProgress";
import SeriesFacts from "@/features/series/SeriesFacts";
import SeriesProgress from "@/features/series/SeriesProgress";
import type { Episode, Season, TvShowDetails } from "@/lib/types";

const episode: Episode = {
  id: 1, name: "Winter Is Coming.", overview: "An English overview.", episodeNumber: 1, seasonNumber: 1,
  airDate: "2011-04-17", runtime: 62, stillPath: null, rating: 8.2,
};
const season = (seasonNumber: number, episodeCount: number): Season =>
  ({ id: seasonNumber, name: `الموسم ${seasonNumber}`, seasonNumber, episodeCount, airDate: "2011-04-17", posterPath: null }) as Season;

describe("series components in Arabic", () => {
  it("SeriesFacts: plural counts, the first-aired date and a tagline that finds its own direction", () => {
    const show = {
      numberOfSeasons: 8, numberOfEpisodes: 73, releaseDate: "2011-04-17", tagline: "Winter is coming.", networks: [],
    } as unknown as TvShowDetails;
    render(<SeriesFacts show={show} />);
    expect(screen.getByText("8 مواسم · 73 حلقة")).toBeInTheDocument();
    expect(screen.getByText("العرض الأول: 17 أبريل 2011")).toBeInTheDocument();
    expect(screen.getByText("Winter is coming.")).toHaveAttribute("dir", "auto");
  });

  it("SeasonPicker and EpisodeList: headings and episode counts", () => {
    render(<SeasonPicker seriesId={1399} seasons={[season(1, 10), season(2, 1), season(3, 2)]} />);
    expect(screen.getByRole("heading", { name: "المواسم" })).toBeInTheDocument();
    expect(screen.getByText("10 حلقات")).toBeInTheDocument();
    expect(screen.getByText("حلقة واحدة")).toBeInTheDocument();
    expect(screen.getByText("حلقتان")).toBeInTheDocument();
    render(<EpisodeList seriesId={1399} episodes={[episode]} />);
    expect(screen.getByRole("heading", { name: "الحلقات" })).toBeInTheDocument();
  });

  it("EpisodeCard: runtime unit, an isolated English name, and the checkbox at the reading end", () => {
    const { container } = render(<EpisodeCard seriesId={1399} episode={episode} />);
    expect(screen.getByText("62 د")).toBeInTheDocument();
    expect(screen.getByText("Winter Is Coming.")).toHaveAttribute("dir", "auto");
    expect(screen.getByText("An English overview.")).toHaveAttribute("dir", "auto");
    expect(screen.getByRole("checkbox", { name: "وضع علامة «تمّت المشاهدة» على الحلقة 1" })).toBeChecked();
    expect(container.querySelector(".end-3")).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/\b(right|left)-\d|\bp[rl]-\d/);
  });

  it("EpisodeWatchToggle page variant names the action", () => {
    render(<EpisodeWatchToggle showId={1399} seasonNumber={1} episodeNumber={1} variant="page" />);
    expect(screen.getByRole("button", { name: "إزالة علامة «تمّت المشاهدة»" })).toBeInTheDocument();
    render(<EpisodeWatchToggle showId={1399} seasonNumber={1} episodeNumber={2} variant="page" />);
    expect(screen.getByRole("button", { name: "وضع علامة «تمّت المشاهدة»" })).toBeInTheDocument();
  });

  it("SeasonProgress and SeriesProgress: progress texts and the season button", () => {
    render(
      <SeasonProgress
        showId={1399}
        seasonNumber={1}
        seasonAirDate="2011-04-17"
        episodes={[{ episodeNumber: 1, airDate: "2011-04-17" }, { episodeNumber: 2, airDate: "2011-04-24" }]}
      />,
    );
    expect(screen.getByRole("progressbar", { name: "الحلقات التي شاهدتَها: 1 من 2" })).toBeInTheDocument();
    expect(screen.getByText("شاهدتَ 1 من 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "وضع علامة «تمّت المشاهدة» على الموسم" })).toBeInTheDocument();
    render(<SeriesProgress showId={1399} seasons={[season(1, 10)]} />);
    expect(screen.getByText("الحلقات التي شاهدتَها: 1 من 10")).toBeInTheDocument();
  });

  it("hide spoilers: the Show button and the page note are Arabic", () => {
    prefs.hideSpoilers = true;
    try {
      // Episode 2: the mocked watched set holds only 1:1.
      render(<EpisodeCard seriesId={1399} episode={{ ...episode, episodeNumber: 2 }} />);
      expect(screen.getByRole("button", { name: "إظهار الحلقة 2" })).toHaveTextContent("إظهار");
      render(<EpisodeSpoilerGate showId={1399} seasonNumber={1} episodeNumber={3} variant="page" />);
      expect(screen.getByText("الصورة والوصف مخفيّان لتجنّب حرق الأحداث.")).toBeInTheDocument();
    } finally {
      prefs.hideSpoilers = false;
    }
  });
});
