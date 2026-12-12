import React from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";
import {
  DISCOVER_LANGUAGES,
  DISCOVER_SORTS,
  TRENDING_TYPES,
  TRENDING_WINDOWS,
  TV_STATUS_FILTERS,
} from "@/lib/types";

// This file renders in Arabic: the setup file's translator, with the other locale.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  const { createTranslator } = await import("use-intl/core");
  const { messages } = await import("@/i18n/messages");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import TrendingToggle from "@/features/media/TrendingToggle";

const ar = createTranslator({ locale: "ar", messages: messages.ar, namespace: "media" });
const en = createTranslator({ locale: "en", messages: messages.en, namespace: "media" });
const bdi = (chunks: React.ReactNode) => <bdi>{chunks}</bdi>;

// React Aria's Tabs needs it and jsdom has none (as in TrendingToggle.test.tsx).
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

describe("media in Arabic", () => {
  it("has a message for every code the filter and trending key maps hold, in both languages", () => {
    const keys = [
      ...DISCOVER_SORTS.map((sort) => `client.filters.sorts.${sort}`),
      ...TV_STATUS_FILTERS.map((status) => `client.filters.statuses.${status}`),
      ...DISCOVER_LANGUAGES.map(({ code }) => `client.filters.languages.${code}`),
      ...TRENDING_TYPES.map((type) => `client.trending.types.${type}`),
      ...TRENDING_WINDOWS.map((window) => `client.trending.windows.${window}`),
    ];
    for (const key of keys) {
      expect(en.has(key as never), `en ${key}`).toBe(true);
      expect(ar.has(key as never), `ar ${key}`).toBe(true);
      expect(ar(key as never), key).not.toBe(en(key as never));
    }
  });

  it("isolates the liked title inside the Arabic sentence", () => {
    render(<h2>{ar.rich("home.becauseYouLiked", { title: "The Matrix", bdi })}</h2>);
    const heading = screen.getByRole("heading");
    expect(heading).toHaveTextContent("لأنك أحببت The Matrix");
    expect(heading.querySelector("bdi")).toHaveTextContent(/^The Matrix$/);
  });

  it("puts the noun first in genre and keyword headings", () => {
    expect(ar("genre.movies.heading", { genre: "حركة" })).toBe("أفلام من نوع حركة");
    render(<h1>{ar.rich("keyword.seriesHeading", { keyword: "superhero", bdi })}</h1>);
    expect(screen.getByRole("heading")).toHaveTextContent("مسلسلات superhero");
  });

  it("words a minimum rating without a trailing plus sign", () => {
    expect(ar("client.filters.ratingAtLeast", { rating: 7 })).toBe("7 فأكثر");
    expect(en("client.filters.ratingAtLeast", { rating: 7 })).toBe("7+");
  });

  it("renders the trending toggle in Arabic", () => {
    render(<TrendingToggle type="person" window="week" />);
    expect(screen.getByRole("tablist", { name: "فئة المحتوى الرائج" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "المشاهير" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "هذا الأسبوع" })).toHaveAttribute("aria-selected", "true");
  });
});
