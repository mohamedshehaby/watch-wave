import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";
import CommandPaletteSearch, { PALETTE_DEBOUNCE_MS, PALETTE_INPUT_ID } from "@/features/search/CommandPaletteSearch";
import SearchResults from "@/features/search/SearchResults";
import SearchTabs from "@/features/search/SearchTabs";
import type { SearchHit } from "@/lib/types";

// The whole file renders as an Arabic page does: a missing Arabic key throws here.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  const { createTranslator: create } = await import("use-intl/core");
  const { messages: all } = await import("@/i18n/messages");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      create({ locale: "ar", messages: all.ar, namespace: namespace as never, timeZone: "UTC" }),
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("q=matrix"),
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const movieHit: SearchHit = {
  kind: "movie", mediaType: "movie", id: 603, title: "The Matrix", overview: "",
  posterPath: "/m.jpg", backdropPath: null, releaseDate: "1999-03-30", rating: 8.2, genres: [],
};
const personHit = (department: string, id = 6384): SearchHit => ({
  kind: "person", id, name: "Keanu Reeves", profilePath: null, knownForDepartment: department, knownFor: [],
});

const t = createTranslator({ locale: "ar", messages: messages.ar, namespace: "search" });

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

describe("search in Arabic: messages", () => {
  it("counts results in all six plural forms, with Latin digits", () => {
    const count = (n: number) => t("client.palette.count", { count: n });
    expect(count(0)).toBe("لا توجد نتائج");
    expect(count(1)).toBe("نتيجة واحدة");
    expect(count(2)).toBe("نتيجتان");
    expect(count(3)).toBe("3 نتائج");
    expect(count(8)).toBe("8 نتائج");
    expect(count(11)).toBe("11 نتيجة");
    expect(count(100)).toBe("100 نتيجة");
  });

  it("quotes the query with «» in the page title", () => {
    expect(t("meta.results", { query: "matrix" })).toBe("نتائج البحث عن «matrix»");
    expect(t("meta.title")).toBe("بحث");
  });

});

describe("search in Arabic: components", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function searchPalette(items: SearchHit[], ok = true) {
    const fetchMock = vi.fn().mockResolvedValue({
      ok, status: ok ? 200 : 502,
      json: async () => (ok ? { items, page: 1, totalPages: 1, totalResults: items.length } : { error: "upstream" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CommandPaletteSearch onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    const input = document.getElementById(PALETTE_INPUT_ID) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "matrix" } });
    await act(async () => {
      vi.advanceTimersByTime(PALETTE_DEBOUNCE_MS);
    });
    return { fetchMock, input };
  }

  it("the palette searches in Arabic and words its rows in Arabic", async () => {
    const { fetchMock, input } = await searchPalette([movieHit, personHit("Acting")]);
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));

    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/search?q=matrix&locale=ar");
    expect(input).toHaveAttribute("dir", "auto");
    expect(input).toHaveAttribute("placeholder", "ابحث عن أفلام ومسلسلات ومشاهير...");
    expect(screen.getByRole("combobox", { name: "ابحث عن أفلام ومسلسلات ومشاهير" })).toBe(input);
    expect(screen.getByRole("listbox", { name: "نتائج البحث" })).toBeInTheDocument();

    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveTextContent(/^The Matrix1999فيلم$/);
    expect(options[1]).toHaveTextContent(/^Keanu Reevesالتمثيلشخص$/);
    expect(options[2]).toHaveTextContent(/^عرض كل نتائج البحث عن «matrix»$/);
    // A Latin title or query inside an Arabic row is isolated.
    expect(screen.getByText("The Matrix")).toHaveAttribute("dir", "auto");
    expect(screen.getByText("matrix").tagName).toBe("BDI");
    expect(screen.getByRole("status")).toHaveTextContent(/^نتيجتان$/);
  });

  it("names a person's department from the same table as the person page, and passes an unknown one through", async () => {
    await searchPalette([personHit("Visual Effects", 1), personHit("Costume & Make-Up", 2), personHit("Creator", 3), personHit("Stunts", 4)]);
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(5));
    expect(screen.getAllByRole("option").slice(0, 4).map((o) => o.textContent)).toEqual([
      "Keanu Reevesالمؤثرات البصريةشخص", "Keanu Reevesالأزياء والمكياجشخص", "Keanu Reevesابتكار الأعمالشخص", "Keanu ReevesStuntsشخص",
    ]);
  });

  it("says in Arabic that search is unavailable", async () => {
    await searchPalette([], false);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("البحث غير متاح حاليًا"));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("labels the tabs with a per-page count", () => {
    render(<SearchTabs query="matrix" counts={{ movie: 4, tv: 0, person: 2 }} activeTab="movie" />);
    expect(screen.getByRole("tablist", { name: "فئة نتائج البحث" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "الأفلام (4 في هذه الصفحة)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "المسلسلات (0 في هذه الصفحة)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "المشاهير (2 في هذه الصفحة)" })).toBeInTheDocument();
  });

  it("shows the empty state with the query isolated", () => {
    render(<SearchResults query="zzzzz" hits={[]} totalPages={1} />);
    expect(screen.getByText("zzzzz").tagName).toBe("BDI");
    expect(screen.getByText("zzzzz").closest("p")).toHaveTextContent(/^لا توجد نتائج للبحث عن «zzzzz»$/);
  });
});
