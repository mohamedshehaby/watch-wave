import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

// This file renders the package in Arabic: both next-intl entry points answer "ar" with the real messages.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  const { createTranslator } = await import("use-intl/core");
  const { messages } = await import("@/i18n/messages");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" }),
  };
});
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("use-intl/core");
  const { messages } = await import("@/i18n/messages");
  return {
    getLocale: async () => "ar",
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import CapNoteLine from "@/features/stats/CapNoteLine";
import GenreBars from "@/features/stats/GenreBars";
import { hoursNoteTexts } from "@/features/stats/HoursSection";
import MonthBars from "@/features/stats/MonthBars";
import RatingHistogram from "@/features/stats/RatingHistogram";
import StatTile from "@/features/stats/StatTile";
import { HistoryDays } from "@/features/history/HistoryDays";
import { buildHistoryDays } from "@/lib/history";
import { ratingHistogram } from "@/lib/stats";

const base = {
  minutes: 0, movies: 0, episodes: 0, estimatedMovies: 0, estimatedEpisodes: 0,
  missingMovies: 0, missingEpisodes: 0, failedMovies: 0, failedEpisodes: 0,
};

describe("stats in Arabic", () => {
  it("writes the hours notes with Arabic plural forms and Latin digits", async () => {
    expect((await hoursNoteTexts({ ...base, episodes: 2000, estimatedEpisodes: 140, movies: 2, estimatedMovies: 1 })).approx).toBe(
      "رقم تقديري: استُخدم متوسط مدة العرض في 140 من أصل 2,000 حلقة و1 من أصل فيلمين.",
    );
    expect((await hoursNoteTexts({ ...base, failedMovies: 2, failedEpisodes: 3 })).approx).toBe(
      "لم يُحتسب ما يلي لتعذّر تحميله: فيلمان و3 حلقات.",
    );
    expect((await hoursNoteTexts({ ...base, missingMovies: 1, missingEpisodes: 11 })).line).toBe(
      "لم يُحتسب ما يلي لعدم توفّر مدة العرض: فيلم واحد و11 حلقة.",
    );
  });

  it("names the caps that left titles out", () => {
    const { container, rerender } = render(<CapNoteLine note={{ movies: 200, shows: 60 }} />);
    expect(container.textContent).toBe("استنادًا إلى أحدث 200 فيلم وأحدث 60 مسلسلًا لديك.");
    rerender(<CapNoteLine note={{ movies: null, shows: 60 }} />);
    expect(container.textContent).toBe("استنادًا إلى أحدث 60 مسلسلًا لديك.");
    rerender(<CapNoteLine note={null} />);
    expect(container.textContent).toBe("");
  });

  it("keeps the genre chart left to right, with our own word for the folded row", () => {
    const genres = [
      { name: "دراما", count: 3 },
      { name: "جريمة", count: 2 },
      { name: "حركة", count: 1 },
      { name: "Other", count: 2, other: true },
    ];
    const { container } = render(<GenreBars genres={genres} titles={5} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "الأنواع المفضّلة حسب عدد الأعمال: دراما 3، جريمة 2، حركة 1، ونوع واحد آخر.",
    );
    expect(container.querySelector("ul")?.getAttribute("dir")).toBe("ltr");
    const table = screen.getByRole("table", { name: "عدد الأعمال لكل نوع" });
    expect(within(table).getAllByRole("rowheader").map((th) => th.textContent)).toEqual(["دراما", "جريمة", "حركة", "أخرى"]);
    expect(container.querySelector("li")?.getAttribute("title")).toBe("دراما: 3 أعمال");
  });

  it("describes the ratings chart in one Arabic sentence", () => {
    render(<RatingHistogram histogram={ratingHistogram([7, 7, 8, 8, 9, 9, 10])} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "تقييماتك من 1 إلى 10: الأكثر تكرارًا 7 و8 و9 (تقييمان لكلٍّ منها)، والمتوسط 8.3 بناءً على 7 تقييمات.",
    );
    expect(screen.getByText("المتوسط 8.3 · 7 تقييمات")).toBeTruthy();
    expect(screen.getByRole("table", { name: "عدد التقييمات لكل درجة" })).toBeTruthy();
  });

  it("names months through Intl and keeps the time axis left to right", () => {
    const months = Array.from({ length: 12 }, () => ({ episodes: 0, movies: 0 }));
    months[0] = { episodes: 4, movies: 1 };
    months[2] = { episodes: 12, movies: 2 };
    render(<MonthBars year={2026} months={months} />);
    const chart = screen.getByRole("img");
    expect(chart.getAttribute("aria-label")).toBe(
      "الحلقات والأفلام المسجّلة في 2026 حسب الشهر: شهران نشطان، وأنشطها مارس: 12 حلقة وفيلمان.",
    );
    expect(chart.getAttribute("dir")).toBe("ltr");
    const legend = screen.getByRole("list", { name: "مفتاح الألوان" });
    expect(within(legend).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["الحلقات", "الأفلام"]);
    const table = screen.getByRole("table", { name: "الحلقات والأفلام لكل شهر" });
    expect(within(table).getAllByRole("rowheader").slice(0, 3).map((th) => th.textContent)).toEqual(["يناير", "فبراير", "مارس"]);
  });

  it("keeps the harness attributes and Latin digits on a tile", () => {
    const { container } = render(<StatTile stat="movies" value={12345} label="أفلام" />);
    const tile = container.querySelector('[data-stat="movies"]');
    expect(tile?.getAttribute("data-value")).toBe("12345");
    expect(tile?.textContent).toBe("12,345أفلام");
  });
});

describe("history in Arabic", () => {
  const at = (iso: string) => new Date(iso);
  const days = buildHistoryDays(
    [{ day: "2024-12-06", titles: 3, shows: 3 }],
    [{ day: "2024-12-06", mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: null, at: at("2024-12-06T10:00:00Z") }],
    [
      { day: "2024-12-06", showId: 1, episodes: 1, seasons: 1, season: 2024, first: 3, last: 3, at: at("2024-12-06T09:00:00Z") },
      { day: "2024-12-06", showId: 2, episodes: 3, seasons: 1, season: 2, first: 3, last: 5, at: at("2024-12-06T08:00:00Z") },
      { day: "2024-12-06", showId: 3, episodes: 11, seasons: 2, season: 1, first: 1, last: 9, at: at("2024-12-06T07:00:00Z") },
    ],
  );

  it("labels days, episodes and the capped line in Arabic, attributes unchanged", () => {
    const shows = new Map([[1, { title: "مسلسل أول", posterPath: null }], [2, null]]);
    const { container } = render(<HistoryDays days={days} shows={shows} />);
    const section = container.querySelector('[data-history-day="2024-12-06"]') as HTMLElement;
    expect(within(section).getByRole("heading", { level: 2 }).textContent).toBe("الجمعة، 6 ديسمبر 2024");
    expect(within(section).getAllByRole("listitem").map((li) => li.getAttribute("data-history-entry"))).toEqual([
      "movie:603", "episodes:1", "episodes:2", "episodes:3",
    ]);
    expect(within(section).getByRole("link", { name: "مسلسل أول الموسم 2024 · الحلقة 3" })).toBeTruthy();
    expect(within(section).getByRole("link", { name: "مسلسل غير معروف الموسم 2 · الحلقات 3-5" })).toBeTruthy();
    expect(within(section).getByRole("link", { name: "مسلسل 11 حلقة" })).toBeTruthy();
    expect(within(section).getByText("فيلم")).toBeTruthy();
    expect(within(section).getByRole("link", { name: "The Matrix" }).getAttribute("dir")).toBe("auto");
    expect(within(section).getByText("مشاهدتان أخريان في ذلك اليوم")).toBeTruthy();
  });
});
