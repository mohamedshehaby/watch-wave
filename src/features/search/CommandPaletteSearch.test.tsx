import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CommandPaletteSearch, {
  PALETTE_DEBOUNCE_MS, PALETTE_INPUT_ID,
} from "@/features/search/CommandPaletteSearch";
import type { SearchHit } from "@/lib/types";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const movieHit: SearchHit = {
  kind: "movie", mediaType: "movie", id: 603, title: "The Matrix", overview: "",
  posterPath: "/m.jpg", backdropPath: null, releaseDate: "1999-03-30", rating: 8.2, genres: [],
};
const personHit: SearchHit = {
  kind: "person", id: 6384, name: "Keanu Reeves", profilePath: null,
  knownForDepartment: "Acting", knownFor: [],
};

function okResponse(items: SearchHit[]) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ items, page: 1, totalPages: 1, totalResults: items.length }),
  };
}

function renderPalette() {
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CommandPaletteSearch onClose={onClose} />
    </QueryClientProvider>,
  );
  const input = document.getElementById(PALETTE_INPUT_ID) as HTMLInputElement;
  return { onClose, input };
}

async function typeAndSettle(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
  await act(async () => {
    vi.advanceTimersByTime(PALETTE_DEBOUNCE_MS);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("CommandPaletteSearch", () => {
  it("waits for the debounce and then fires exactly one request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse([movieHit]));
    vi.stubGlobal("fetch", fetchMock);
    const { input } = renderPalette();

    fireEvent.change(input, { target: { value: "mat" } });
    fireEvent.change(input, { target: { value: "matr" } });
    fireEvent.change(input, { target: { value: "matrix" } });
    await act(async () => {
      vi.advanceTimersByTime(PALETTE_DEBOUNCE_MS - 1);
    });
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/search?q=matrix");
  });

  it("never requests anything for a blank query and shows no listbox", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse([]));
    vi.stubGlobal("fetch", fetchMock);
    const { input } = renderPalette();
    await typeAndSettle(input, "   ");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("renders one option per hit plus the 'Search all results' row", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit, personHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));
    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveTextContent("The Matrix");
    expect(options[1]).toHaveTextContent("Keanu Reeves");
    expect(options[2]).toHaveTextContent("Search all results for “matrix”");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
  });

  it("moves the active option with the arrow keys, wrapping at both ends", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit, personHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(screen.getAllByRole("option")[2]).toHaveAttribute("aria-selected", "true");
  });

  it("navigates to the active row on Enter and closes the palette", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit, personHit])));
    const { input, onClose } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/people/6384");
    expect(onClose).toHaveBeenCalled();
  });

  it("Enter on the last row goes to the full search page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));

    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/search?q=matrix");
  });

  it("clicking a row navigates to it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));

    fireEvent.click(screen.getAllByRole("option")[0]);
    expect(push).toHaveBeenCalledWith("/movies/603");
  });

  it("closes on Escape without navigating", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    const { input, onClose } = renderPalette();
    await typeAndSettle(input, "matrix");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows 'Search is unavailable' when /api/search fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({ error: "upstream" }) }));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getByText("Search is unavailable")).toBeInTheDocument());
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
  it("Enter before the first debounce elapses goes to the full search page for the typed text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse([movieHit]));
    vi.stubGlobal("fetch", fetchMock);
    const { input, onClose } = renderPalette();

    fireEvent.change(input, { target: { value: "  matrix " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/search?q=matrix");
    expect(onClose).toHaveBeenCalled();
  });

  it("Enter before the debounce catches up ignores the previous query's rows", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    const { input, onClose } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));

    fireEvent.change(input, { target: { value: "neo" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/search?q=neo");
    expect(onClose).toHaveBeenCalled();
  });

  it("exposes the input as a list-autocomplete combobox controlling the listbox", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    renderPalette();
    const combobox = screen.getByRole("combobox", { name: "Search movies, series and people" });
    expect(combobox).toHaveAttribute("aria-autocomplete", "list");
    expect(combobox).toHaveAttribute("aria-expanded", "false");
    expect(combobox).not.toHaveAttribute("aria-activedescendant");

    await typeAndSettle(combobox, "matrix");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));
    const listbox = screen.getByRole("listbox");
    expect(listbox.id).not.toBe("");
    expect(combobox).toHaveAttribute("aria-controls", listbox.id);
    expect(combobox).toHaveAttribute("aria-expanded", "true");
    expect(combobox).toHaveAttribute("aria-activedescendant", screen.getAllByRole("option")[0].id);
  });

  it("announces the hit count in a polite status region", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit, personHit])));
    const { input } = renderPalette();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("");

    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(status).toHaveTextContent("2 results"));
  });

  it("announces a single hit in the singular", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit])));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/^1 result$/));
  });

  it("announces 'No results' when the search comes back empty", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([])));
    const { input } = renderPalette();
    await typeAndSettle(input, "zzzz");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No results"));
  });

  it("announces the error in the status region", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({ error: "upstream" }) }));
    const { input } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Search is unavailable"));
  });

  it("leaves no hidden active row when the search fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({ error: "upstream" }) }));
    const { input, onClose } = renderPalette();
    await typeAndSettle(input, "matrix");
    await waitFor(() => expect(screen.getByText("Search is unavailable")).toBeInTheDocument());

    expect(input).not.toHaveAttribute("aria-activedescendant");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("scrolls the active option into view as it moves", async () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([movieHit, personHit])));
      const { input } = renderPalette();
      await typeAndSettle(input, "matrix");
      await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));
      scrollIntoView.mockClear();

      fireEvent.keyDown(input, { key: "ArrowDown" });
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getAllByRole("option")[1]);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
